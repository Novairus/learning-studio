# LearnPath Studio

**Herramienta visual de autoría para crear recorridos de aprendizaje interactivos basados en video.**

Un servicio independiente donde profesores y creadores de contenido pueden armar grafos de videos educativos con preguntas, respuestas y caminos de refuerzo — todo desde una interfaz visual tipo canvas.

> ⚠️ Este servicio es **el editor/gestor de contenido**. NO es el reproductor final del alumno. Existe un servicio separado que consume la API de este sistema para reproducir los recorridos.

---

## Stack

| Componente | Tecnología |
|---|---|
| Backend | Python 3.12, FastAPI, SQLAlchemy 2.x, Alembic |
| Frontend | React 18, TypeScript, Vite, React Flow, Zustand, Tailwind CSS |
| Base de datos | PostgreSQL 16 |
| Video | Cloudflare Stream (abstracción desacoplada) |
| Infraestructura | Docker, docker-compose |

---

## Inicio rápido

### 1. Clonar y configurar variables de entorno

```bash
cp .env.example .env
```

### 2. Configurar Cloudflare Stream (para subir videos)

Necesitás dos cosas de Cloudflare:

**Account ID** — en `dash.cloudflare.com`, entrá a cualquier dominio o a Stream. El Account ID aparece en la sidebar derecha o en la URL: `dash.cloudflare.com/{ACCOUNT_ID}/stream`.

**API Token con permiso Stream:Edit** — en `dash.cloudflare.com/profile/api-tokens`:
1. Click "Create Token"
2. Seleccionar "Custom token"
3. En Account permissions → agregar **Cloudflare Stream: Edit**
4. Crear y copiar el token

Editar `.env`:
```bash
CLOUDFLARE_ACCOUNT_ID=tu_account_id
CLOUDFLARE_STREAM_API_TOKEN=tu_api_token
CLOUDFLARE_STREAM_CUSTOMER_SUBDOMAIN=   # se autocompleta, dejar vacío al inicio
```

> Sin estas variables, la subida de videos no funciona, pero el resto de la herramienta sí.

### 3. Levantar con Docker Compose

```bash
docker-compose up --build
```

Esto levanta:
- **PostgreSQL** (red interna, no expuesto)
- **Backend API** (red interna, no expuesto)
- **Frontend** en `http://localhost:${FRONTEND_PORT}` (default: `5173`)

Para usar otro puerto, cambiar `FRONTEND_PORT` en `.env`:
```bash
FRONTEND_PORT=3000
```

### 3. Crear datos de prueba

```bash
docker-compose exec backend python -m app.utils.seed
```

Esto crea un curso de ejemplo ("Matemáticas Básicas: Suma") con 5 bloques, opciones y conexiones.

### 4. Abrir el editor

Ir a **http://localhost:5173** (o el puerto configurado) en el navegador.

---

## Desarrollo local (sin Docker)

### Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Asegurate de tener PostgreSQL corriendo y configurado en .env
export DATABASE_URL=postgresql+asyncpg://postgres:postgres@localhost:5432/learnpath

uvicorn app.main:app --reload --port 8000
```

### Frontend

```bash
cd frontend
npm install
VITE_API_PROXY_TARGET=http://localhost:8000 npm run dev
```

---

## API Documentation

Con Docker corriendo, la API está accesible a través del proxy del frontend:
- **Swagger UI**: http://localhost:5173/docs (proxied)
- **Acceso directo** (solo dentro de la red Docker): `http://backend:8000/docs`

> **Nota:** El backend y la base de datos NO están expuestos al host. Todo el tráfico pasa por el frontend via proxy de Vite (`/api/*` → `backend:8000`).

### Endpoints principales

#### Cursos
| Método | Ruta | Descripción |
|---|---|---|
| POST | `/api/v1/courses` | Crear curso |
| GET | `/api/v1/courses` | Listar cursos |
| GET | `/api/v1/courses/{id}` | Obtener curso |
| PATCH | `/api/v1/courses/{id}` | Actualizar curso |
| DELETE | `/api/v1/courses/{id}` | Eliminar curso |

#### Bloques
| Método | Ruta | Descripción |
|---|---|---|
| POST | `/api/v1/courses/{id}/blocks` | Crear bloque |
| GET | `/api/v1/courses/{id}/blocks` | Listar bloques del curso |
| GET | `/api/v1/courses/{id}/blocks/{bid}` | Obtener bloque |
| PATCH | `/api/v1/courses/{id}/blocks/{bid}` | Actualizar bloque |
| DELETE | `/api/v1/courses/{id}/blocks/{bid}` | Eliminar bloque |
| PUT | `/api/v1/courses/{id}/blocks/positions` | Actualizar posiciones (batch) |

#### Opciones de respuesta
| Método | Ruta | Descripción |
|---|---|---|
| POST | `/api/v1/courses/{id}/blocks/{bid}/options` | Crear opción |
| PATCH | `/api/v1/courses/{id}/blocks/{bid}/options/{oid}` | Actualizar opción |
| DELETE | `/api/v1/courses/{id}/blocks/{bid}/options/{oid}` | Eliminar opción |

#### Grafo (consumo externo)
| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/v1/courses/{id}/graph/playback` | Grafo completo para el reproductor |
| GET | `/api/v1/courses/{id}/graph/visualization` | Grafo con posiciones para el editor |
| GET | `/api/v1/courses/{id}/graph/validate` | Validar estructura del grafo |
| GET | `/api/v1/courses/{id}/graph/root` | Obtener bloque inicial |

#### Videos — Upload y gestión
| Método | Ruta | Descripción |
|---|---|---|
| POST | `/api/v1/videos/request-upload` | Paso 1: Solicitar URL de upload directo a Cloudflare |
| POST | `/api/v1/videos/{uid}/confirm` | Paso 3: Confirmar upload, guardar referencia en DB |
| GET | `/api/v1/videos/{uid}/status` | Consultar estado de procesamiento en Cloudflare |
| GET | `/api/v1/videos` | Listar assets registrados en DB |
| POST | `/api/v1/videos` | Registrar video asset manualmente |
| GET | `/api/v1/videos/{asset_id}` | Obtener un video asset |
| GET | `/api/v1/videos/provider/list` | Listar videos desde Cloudflare |
| POST | `/api/v1/videos/sync-from-provider` | Sincronizar desde Cloudflare |

**Flujo de upload (el video nunca pasa por el backend):**

```
Frontend                    Backend                     Cloudflare
   │                           │                            │
   ├── POST /request-upload ──►│                            │
   │                           ├── POST /direct_upload ────►│
   │                           │◄── {uid, uploadURL} ───────┤
   │◄── {uid, upload_url} ─────┤                            │
   │                           │                            │
   ├── POST file ──────────────┼───────────────────────────►│
   │◄── 200 OK ───────────────┼────────────────────────────┤
   │                           │                            │
   ├── POST /{uid}/confirm ───►│                            │
   │                           ├── GET /stream/{uid} ──────►│
   │                           │◄── metadata ───────────────┤
   │                           │ (guarda VideoAsset en DB)  │
   │◄── {video_asset} ────────┤                            │
   │                           │                            │
   ├── PATCH block ───────────►│ (asocia video_asset_id)    │
```

---

## Modelo de datos

```
Course
├── id (UUID)
├── title
├── description
├── status (draft | published | archived)
├── root_block_id → LearningBlock
└── timestamps

LearningBlock
├── id (UUID)
├── course_id → Course
├── title, summary
├── block_type (content | question | remedial | ending)
├── video_asset_id → VideoAsset
├── has_question, question_text
├── correct_next_block_id → LearningBlock
├── incorrect_next_block_id → LearningBlock
├── default_next_block_id → LearningBlock
├── position_x, position_y
└── timestamps

BlockOption
├── id (UUID)
├── block_id → LearningBlock
├── label, order_index, is_correct
└── timestamps

VideoAsset
├── id (UUID)
├── provider, provider_asset_id
├── playback_url, thumbnail_url
├── duration_seconds, title
├── metadata_json
└── timestamps
```

---

## Arquitectura

```
┌──────────────────┐     ┌──────────────────┐
│  Frontend (SPA)  │────▶│  Backend (API)   │
│  React + Vite    │     │  FastAPI          │
│  React Flow      │     │  SQLAlchemy       │
│  Zustand         │     │  Pydantic         │
└──────────────────┘     └────────┬─────────┘
                                  │
                    ┌─────────────┼─────────────┐
                    │             │             │
               ┌────▼────┐  ┌────▼────┐  ┌────▼────────┐
               │ Postgres │  │ CF Stream│  │ Servicio de │
               │          │  │ (videos) │  │ reproducción│
               └──────────┘  └─────────┘  │ (externo)   │
                                          └─────────────┘
```

El servicio de reproducción externo consulta los endpoints `/graph/playback` y `/graph/root` para renderizar la experiencia del alumno.

---

## Testing

```bash
# Backend
docker-compose exec backend python -m pytest tests/ -v

# O localmente
cd backend && python -m pytest tests/ -v
```

---

## Variables de entorno

| Variable | Descripción | Default |
|---|---|---|
| `APP_ENV` | Entorno | `development` |
| `DATABASE_URL` | Connection string PostgreSQL | ver `.env` |
| `CORS_ALLOWED_ORIGINS` | Orígenes permitidos (comma-separated) | `http://localhost:5173` |
| `CLOUDFLARE_ACCOUNT_ID` | ID de cuenta Cloudflare | (vacío) |
| `CLOUDFLARE_STREAM_API_TOKEN` | Token de API de Stream | (vacío) |
| `CLOUDFLARE_STREAM_CUSTOMER_SUBDOMAIN` | Subdominio de Stream | (vacío) |
| `LOG_LEVEL` | Nivel de logging | `INFO` |
| `FRONTEND_PORT` | Puerto expuesto del frontend en el host | `5173` |

> **Nota de seguridad:** Solo el frontend está expuesto al host. El backend y PostgreSQL son accesibles únicamente dentro de la red interna de Docker.

---

## Estructura del proyecto

```
learnpath-studio/
├── backend/
│   ├── app/
│   │   ├── api/v1/          # Routers (courses, blocks, graph, videos)
│   │   ├── core/            # Config, logging
│   │   ├── db/              # Session, engine
│   │   ├── models/          # SQLAlchemy models
│   │   ├── schemas/         # Pydantic schemas
│   │   ├── services/        # Graph validator, video provider
│   │   ├── repositories/    # Data access layer
│   │   └── utils/           # Seed, helpers
│   ├── alembic/             # Migrations
│   ├── tests/
│   ├── Dockerfile
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── api/             # API client (axios)
│   │   ├── components/
│   │   │   ├── canvas/      # React Flow canvas + custom nodes
│   │   │   ├── layout/      # Sidebar, topbar
│   │   │   └── panels/      # Block edit panel
│   │   ├── hooks/           # Zustand store
│   │   ├── types/           # TypeScript interfaces
│   │   └── styles/          # Global CSS
│   ├── Dockerfile
│   └── package.json
├── docker-compose.yml
├── .env
└── README.md
```
