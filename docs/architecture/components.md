# Diagrama de componentes

Vista de alto nivel del sistema. Muestra los servicios que componen Learning Studio, sus dependencias y los puertos por los que se hablan.

```mermaid
flowchart LR
    subgraph Cliente["Navegador del autor"]
        UI["Frontend<br/>React + Vite + Zustand<br/>@xyflow/react"]
    end

    subgraph Stack["Docker Compose — red interna"]
        FE["Servicio: frontend<br/>node:20-alpine<br/>:5173"]
        BE["Servicio: backend<br/>FastAPI + Uvicorn<br/>:8000"]
        DB[("Servicio: db<br/>PostgreSQL 16<br/>:5432")]
    end

    subgraph Externo["Servicios externos"]
        CF["Cloudflare Stream<br/>API + Direct Upload"]
        Player["Playback Service<br/>(consumidor externo)"]
    end

    UI -->|HTTP / vite dev| FE
    UI -->|HTTP /api/v1/*| BE
    UI -->|PUT binario directo| CF

    FE -.->|build / hot reload| UI

    BE -->|SQLAlchemy async<br/>asyncpg| DB
    BE -->|HTTPS REST<br/>request-upload, get-video, list| CF

    Player -->|GET /graph/playback<br/>GET /graph/navigate/*| BE

    classDef ext fill:#fef3c7,stroke:#d97706
    classDef svc fill:#dbeafe,stroke:#2563eb
    classDef db fill:#dcfce7,stroke:#16a34a
    class CF,Player ext
    class FE,BE svc
    class DB db
```

## Componentes

### Frontend (`frontend/`)

- **Stack:** React 18, TypeScript, Vite, TailwindCSS, Zustand (estado), `@xyflow/react` (canvas de grafo), Axios.
- **Responsabilidad:** editor visual del curso. El autor arma el grafo de bloques (nodos y aristas), edita preguntas/opciones, sube videos y dispara validaciones contra el backend.
- **Comunicación:** habla con el backend vía `/api/v1/*` (proxy de Vite hacia `backend:8000` en dev). Sube videos **directo** a Cloudflare — el binario nunca pasa por el backend.

### Backend (`backend/`)

- **Stack:** FastAPI, Uvicorn, SQLAlchemy 2 async, asyncpg, Pydantic v2, Alembic, structlog.
- **Estructura por capas:**
  - `api/v1/` — routers HTTP (`courses`, `blocks`, `graph`, `videos`).
  - `repositories/` — acceso a datos (un repo por agregado).
  - `services/` — lógica de dominio (`graph_validator`, `video_provider`).
  - `models/` — entidades SQLAlchemy.
  - `schemas/` — Pydantic in/out.
  - `core/` — config y logging.
- **Endpoints expuestos:** ver [api/endpoints.md](../api/endpoints.md).
- **Healthcheck:** `GET /health`.

### Base de datos (`db`)

- PostgreSQL 16 alpine. Volumen persistente `pgdata`.
- Esquema: ver [database/schema.md](../database/schema.md).
- En dev las tablas se crean al arrancar (`Base.metadata.create_all` en el lifespan); para prod se usa Alembic (`backend/alembic/`).

### Cloudflare Stream

- Provider de video. El backend pide un *direct upload URL*, el frontend sube el archivo, el backend confirma y guarda metadata (`playback_url`, `thumbnail_url`, `duration_seconds`).
- Único servicio externo del sistema.

### Playback Service (consumidor externo)

- No es parte de este repo. Es el reproductor que usa el alumno final.
- Consume dos contratos del backend:
  - `GET /api/v1/courses/{id}/graph/playback` — grafo completo precargado.
  - `GET /api/v1/courses/{id}/graph/navigate/start` y `/navigate/{block_id}` — navegación incremental con preload del próximo bloque.

## Decisiones de diseño relevantes

- **Upload directo a Cloudflare:** evita que el binario pase por el backend (escala lineal en costos de egress y CPU).
- **Grafo binario con default:** cada bloque tiene hasta 3 salidas (`correct_next`, `incorrect_next`, `default_next`). Permite tanto branching por respuesta como flujo lineal.
- **`root_block_id` en `courses`:** el primer bloque creado se autopromueve a raíz; al borrarlo la referencia se limpia.
- **Validación del grafo en el backend** (`graph_validator`): antes de publicar un curso, el backend detecta nodos huérfanos, ciclos no permitidos, etc.
