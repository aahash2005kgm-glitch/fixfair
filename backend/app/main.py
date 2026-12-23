import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.api import (
    auth,
    demo,
    events,
    inventory,
    notifications,
    public,
    repairs,
    reports,
    workstations,
    ws,
)
from app.config import get_settings
from app.database import Base, engine

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("fixfair")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    settings.upload_path.mkdir(parents=True, exist_ok=True)
    # Ensure tables exist for local dev if migrations haven't been run yet; Alembic manages schema changes.
    Base.metadata.create_all(bind=engine)
    logger.info("FIXFAIR backend started (env=%s)", settings.APP_ENV)
    yield
    logger.info("FIXFAIR backend shutting down")


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="FIXFAIR API",
        description="Real-time community repair event coordination platform.",
        version="1.0.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        return response

    @app.exception_handler(Exception)
    async def global_exception_handler(_request: Request, exc: Exception):
        logger.error("Unhandled server error: %s", type(exc).__name__)
        return JSONResponse(
            status_code=500,
            content={"detail": "An unexpected internal error occurred."},
        )

    app.mount("/uploads", StaticFiles(directory=str(settings.upload_path)), name="uploads")

    @app.get("/api/health", tags=["health"])
    def health():
        return {"status": "ok", "service": "FIXFAIR"}

    app.include_router(auth.router)
    app.include_router(events.router)
    app.include_router(public.router)
    app.include_router(repairs.router)
    app.include_router(workstations.router)
    app.include_router(inventory.router)
    app.include_router(reports.router)
    app.include_router(notifications.router)
    app.include_router(demo.router)
    app.include_router(ws.router)

    # Serve built React SPA when frontend/dist exists (single-service hosting)
    frontend_dist = Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"
    if frontend_dist.is_dir():
        assets_dir = frontend_dist / "assets"
        if assets_dir.is_dir():
            app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

        @app.get("/{full_path:path}", include_in_schema=False)
        async def serve_spa(full_path: str):
            if full_path.startswith(("api/", "ws/", "uploads/")):
                return JSONResponse(status_code=404, content={"detail": "Not found."})
            candidate = (frontend_dist / full_path).resolve()
            if full_path and str(candidate).startswith(str(frontend_dist.resolve())) and candidate.is_file():
                return FileResponse(str(candidate))
            return FileResponse(str(frontend_dist / "index.html"))

    return app


app = create_app()
