import os

# Running this entry point always starts the in-process mail worker, even when
# a prior deployment's .env still has MAIL_WORKER_ENABLED=false.
if __name__ == "__main__":
    os.environ["MAIL_WORKER_ENABLED"] = "true"

import uvicorn
from yo.core.config import settings

if __name__ == "__main__":
    print(f"Starting {settings.PROJECT_NAME} server at http://{settings.HOST}:{settings.PORT}")
    print(f"Interactive Swagger documentation at http://{settings.HOST}:{settings.PORT}/docs")
    uvicorn.run(
        "yo.main:app",
        host=settings.HOST,
        port=settings.PORT,
        reload=settings.DEBUG
    )
