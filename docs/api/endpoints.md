# Endpoints de la API

Todos los endpoints están versionados bajo `/api/v1`. Definición canónica en [backend/app/api/v1/](../../backend/app/api/v1/).

| Tag        | Prefijo                                       | Archivo                                                                |
| ---------- | --------------------------------------------- | ---------------------------------------------------------------------- |
| `courses`  | `/api/v1/courses`                             | [courses.py](../../backend/app/api/v1/courses.py)                      |
| `blocks`   | `/api/v1/courses/{course_id}/blocks`          | [blocks.py](../../backend/app/api/v1/blocks.py)                        |
| `graph`    | `/api/v1/courses/{course_id}/graph`           | [graph.py](../../backend/app/api/v1/graph.py)                          |
| `videos`   | `/api/v1/videos`                              | [videos.py](../../backend/app/api/v1/videos.py)                        |
| (root)     | `/health`                                     | [main.py](../../backend/app/main.py)                                   |

---

## Health

| Método | Path     | Descripción                                | Respuesta                              |
| ------ | -------- | ------------------------------------------ | -------------------------------------- |
| `GET`  | `/health` | Liveness probe. Usado por Docker healthcheck. | `200 {"status":"ok","version":"..."}` |

---

## `courses`

CRUD del agregado raíz.

| Método   | Path                    | Descripción                          | Body / Query                          | Respuesta                       |
| -------- | ----------------------- | ------------------------------------ | ------------------------------------- | ------------------------------- |
| `POST`   | `/courses`              | Crea un curso (`status=draft`).      | `CourseCreate {title, description?}`  | `201 CourseResponse`            |
| `GET`    | `/courses`              | Lista paginada.                      | `?skip=0&limit=50`                    | `200 CourseListResponse`        |
| `GET`    | `/courses/{course_id}`  | Detalle.                             | —                                     | `200 CourseResponse` / `404`    |
| `PATCH`  | `/courses/{course_id}`  | Update parcial (incluye `status`).   | `CourseUpdate` (campos opcionales)    | `200 CourseResponse` / `404`    |
| `DELETE` | `/courses/{course_id}`  | Borra el curso y sus bloques (cascada). | —                                  | `204` / `404`                   |

---

## `blocks`

Bloques (nodos del grafo) y sus opciones de respuesta.

### Bloques

| Método   | Path                                                | Descripción                                                                 | Body / Query                       | Respuesta                                  |
| -------- | --------------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------- | ------------------------------------------ |
| `POST`   | `/courses/{course_id}/blocks`                       | Crea un bloque. Si es el primero, se autopromueve a `root_block_id` del curso. | `LearningBlockCreate` (con `options[]` inline opcional) | `201 LearningBlockResponse` / `404` |
| `GET`    | `/courses/{course_id}/blocks`                       | Lista todos los bloques del curso.                                          | —                                  | `200 LearningBlockResponse[]`              |
| `GET`    | `/courses/{course_id}/blocks/{block_id}`            | Detalle.                                                                    | —                                  | `200 LearningBlockResponse` / `404`        |
| `PATCH`  | `/courses/{course_id}/blocks/{block_id}`            | Update parcial. Aquí se setean `correct_next_block_id`, `video_asset_id`, etc. | `LearningBlockUpdate`            | `200 LearningBlockResponse` / `404`        |
| `DELETE` | `/courses/{course_id}/blocks/{block_id}`            | Borra el bloque. Limpia referencias entrantes (`*_next_block_id` en otros bloques) y `root_block_id` si corresponde. | —                                  | `204` / `404`                              |
| `PUT`    | `/courses/{course_id}/blocks/positions`             | Update batch de posiciones del canvas (drag end).                           | `BatchPositionUpdate {positions:[{id, position_x, position_y}]}` | `204`        |

### Opciones de respuesta

| Método   | Path                                                                       | Descripción      | Body                  | Respuesta                          |
| -------- | -------------------------------------------------------------------------- | ---------------- | --------------------- | ---------------------------------- |
| `POST`   | `/courses/{course_id}/blocks/{block_id}/options`                           | Crea una opción. | `BlockOptionCreate`   | `201 BlockOptionResponse` / `404`  |
| `PATCH`  | `/courses/{course_id}/blocks/{block_id}/options/{option_id}`               | Update parcial.  | `BlockOptionUpdate`   | `200 BlockOptionResponse` / `404`  |
| `DELETE` | `/courses/{course_id}/blocks/{block_id}/options/{option_id}`               | Borra la opción. | —                     | `204` / `404`                      |

---

## `graph`

Vistas y operaciones sobre el grafo del curso. **Es el contrato que consume el playback service externo**.

| Método | Path                                                  | Descripción                                                                                                                           | Respuesta                          |
| ------ | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| `GET`  | `/courses/{course_id}/graph/playback`                 | **Bulk fetch** del grafo completo (curso + bloques + opciones + URLs de video) optimizado para el reproductor.                        | `200 CourseGraphPlayback` / `404`  |
| `GET`  | `/courses/{course_id}/graph/navigate/start`           | Devuelve el bloque raíz + preload (URL y duración) de los próximos bloques posibles. Punto de entrada para navegación incremental.    | `200 NavigateBlockResponse` / `404` |
| `GET`  | `/courses/{course_id}/graph/navigate/{block_id}`      | Igual que `start` pero para un bloque arbitrario. El player lo llama cada vez que el alumno avanza.                                   | `200 NavigateBlockResponse` / `404` |
| `GET`  | `/courses/{course_id}/graph/visualization`            | Grafo en formato `{nodes, edges}` para el editor visual del frontend (incluye posiciones y aristas tipadas: `correct`/`incorrect`/`default`). | `200 GraphVisualization` / `404`   |
| `GET`  | `/courses/{course_id}/graph/validate`                 | Corre el `graph_validator` (nodos huérfanos, ciclos, opciones sin correcta, etc.) y devuelve `issues[]`.                              | `200 CourseValidation` / `404`     |
| `GET`  | `/courses/{course_id}/graph/root`                     | Devuelve el bloque raíz del curso (o `null`).                                                                                         | `200 LearningBlockResponse \| null` / `404` |

**`NavigateBlockResponse`** incluye `is_ending: bool` (todos los `*_next_block_id` son nulos) y `correct_next` / `incorrect_next` / `default_next` con `playback_url` y `duration_seconds` para que el player precargue el siguiente video.

---

## `videos`

Maneja el ciclo de vida del video con Cloudflare Stream. **El binario nunca pasa por el backend.**

### Flujo de upload

| Método | Path                                | Descripción                                                                                                                                                  | Respuesta                            |
| ------ | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------ |
| `POST` | `/videos/request-upload`            | **Paso 1:** pide a Cloudflare una URL de direct upload. El frontend va a subir el archivo a esa URL.                                                         | `200 RequestUploadResponse {uid, upload_url}` / `502` / `503` |
| `POST` | `/videos/{provider_uid}/confirm`    | **Paso 3** (post-upload): el backend consulta a Cloudflare por la metadata, crea el `VideoAsset` en la DB. Idempotente — si ya existe, devuelve el existente. | `200 ConfirmUploadResponse {video_asset, ready_to_stream}` / `404` |
| `GET`  | `/videos/{provider_uid}/status`     | Polling para saber si el video terminó de procesarse. Actualiza el registro local si la metadata cambió.                                                     | `200 {ready_to_stream, duration_seconds, playback_url, thumbnail_url}` / `404` |

### CRUD local

| Método | Path                  | Descripción                                                              | Respuesta                            |
| ------ | --------------------- | ------------------------------------------------------------------------ | ------------------------------------ |
| `GET`  | `/videos`             | Lista assets registrados localmente.                                     | `200 VideoAssetResponse[]`           |
| `GET`  | `/videos/{asset_id}`  | Detalle de un asset.                                                     | `200 VideoAssetResponse` / `404`     |
| `POST` | `/videos`             | Registra manualmente un asset que ya existe en Cloudflare.               | `201 VideoAssetResponse` / `409`     |

### Utilidades del provider

| Método | Path                              | Descripción                                                                          | Respuesta                          |
| ------ | --------------------------------- | ------------------------------------------------------------------------------------ | ---------------------------------- |
| `GET`  | `/videos/provider/list`           | Lista los videos en Cloudflare (no necesariamente registrados localmente).           | `200 [video_data]`                 |
| `POST` | `/videos/sync-from-provider`      | Pull desde Cloudflare: registra cualquier video que exista allá pero no en la DB local. | `200 {synced, total_remote}`    |

---

## Códigos de error comunes

| Código | Cuándo                                                                                       |
| ------ | -------------------------------------------------------------------------------------------- |
| `404`  | Recurso no encontrado (curso, bloque, opción, video asset, root_block_id no seteado).        |
| `409`  | Conflicto: video asset ya registrado.                                                        |
| `422`  | Body inválido (Pydantic).                                                                    |
| `502`  | Error al hablar con Cloudflare.                                                              |
| `503`  | Provider no configurado (faltan credenciales de Cloudflare en `.env`).                       |

## OpenAPI

Documentación interactiva auto-generada por FastAPI:

- Swagger UI: `http://localhost:8000/docs`
- ReDoc: `http://localhost:8000/redoc`
- Esquema crudo: `http://localhost:8000/openapi.json`
