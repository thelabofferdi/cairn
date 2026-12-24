use crate::{Store, model::*};
use anyhow::Result;
use axum::{
    Json, Router,
    body::Body,
    extract::{DefaultBodyLimit, Path, State},
    http::{HeaderMap, Request, StatusCode, header},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, patch, post},
};
use std::sync::Arc;
use uuid::Uuid;

#[derive(Clone)]
pub struct ApiToken(Arc<String>);

pub fn router(store: Store, token: String) -> Router {
    let routes = Router::new()
        .route("/health", get(health))
        .route("/projects", get(list_projects).post(start_project))
        .route("/projects/{id}", get(get_workspace))
        .route("/projects/{id}/documents", get(list_documents))
        .route("/documents", post(write_document))
        .route("/tasks", post(create_task))
        .route("/tasks/{id}", patch(update_task))
        .route("/events", post(append_event))
        .with_state(store)
        .route_layer(middleware::from_fn_with_state(ApiToken(Arc::new(token)), authorize))
        .layer(DefaultBodyLimit::max(2_500_000));
    Router::new().nest("/api/v1", routes)
}

async fn authorize(State(expected): State<ApiToken>, headers: HeaderMap, request: Request<Body>, next: Next) -> Response {
    let valid = headers.get(header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "))
        .is_some_and(|provided| provided == expected.0.as_str());
    if valid { next.run(request).await } else { (StatusCode::UNAUTHORIZED, Json(serde_json::json!({"error":"Authentification agent invalide"}))).into_response() }
}

async fn health() -> Json<serde_json::Value> { Json(serde_json::json!({"status":"ok", "version": crate::VERSION, "service":"cairn"})) }
async fn list_projects(State(store): State<Store>) -> Result<Json<Vec<ProjectSummary>>, AppError> { Ok(Json(store.list_projects()?)) }
async fn start_project(State(store): State<Store>, Json(request): Json<StartProject>) -> Result<Json<ProjectSummary>, AppError> { Ok(Json(store.start_project(request)?)) }
async fn get_workspace(State(store): State<Store>, Path(id): Path<Uuid>) -> Result<Json<Workspace>, AppError> { Ok(Json(store.workspace(id)?)) }
async fn list_documents(State(store): State<Store>, Path(id): Path<Uuid>) -> Result<Json<Vec<Document>>, AppError> { Ok(Json(store.list_documents(id)?)) }
async fn write_document(State(store): State<Store>, Json(request): Json<WriteDocument>) -> Result<Json<Document>, AppError> { Ok(Json(store.write_document(request)?)) }
async fn create_task(State(store): State<Store>, Json(request): Json<NewTask>) -> Result<Json<Task>, AppError> { Ok(Json(store.create_task(request)?)) }
async fn update_task(State(store): State<Store>, Path(id): Path<Uuid>, Json(request): Json<UpdateTask>) -> Result<Json<Task>, AppError> { Ok(Json(store.update_task(id, request)?)) }
async fn append_event(State(store): State<Store>, Json(request): Json<NewEvent>) -> Result<Json<WorkEvent>, AppError> { Ok(Json(store.add_event(request)?)) }

pub struct AppError(StatusCode, anyhow::Error);
impl<E: Into<anyhow::Error>> From<E> for AppError {
    fn from(error: E) -> Self {
        let error = error.into();
        let message = error.to_string();
        let status = if error.downcast_ref::<rusqlite::Error>().is_some() {
            StatusCode::INTERNAL_SERVER_ERROR
        } else if message.contains("inconnu") || message.contains("introuvable") {
            StatusCode::NOT_FOUND
        } else { StatusCode::BAD_REQUEST };
        Self(status, error)
    }
}
impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        (self.0, Json(serde_json::json!({"error": self.1.to_string()}))).into_response()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use http_body_util::BodyExt;
    use tower::ServiceExt;

    #[tokio::test]
    async fn api_requires_a_token_and_lists_projects() {
        let temp = tempfile::tempdir().unwrap();
        let store = Store::open(temp.path()).unwrap();
        let app = router(store.clone(), "12345678901234567890123456789012".into());
        let unauthorized = app.clone().oneshot(Request::get("/api/v1/projects").body(Body::empty()).unwrap()).await.unwrap();
        assert_eq!(unauthorized.status(), StatusCode::UNAUTHORIZED);
        let authorized = app.oneshot(Request::get("/api/v1/projects").header("authorization", "Bearer 12345678901234567890123456789012").body(Body::empty()).unwrap()).await.unwrap();
        assert_eq!(authorized.status(), StatusCode::OK);
        let body = authorized.into_body().collect().await.unwrap().to_bytes();
        assert_eq!(serde_json::from_slice::<Vec<ProjectSummary>>(&body).unwrap(), Vec::new());
    }
}
