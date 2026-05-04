# Modelo de datos

PostgreSQL 16. Cuatro tablas + tres enums. Definiciones canónicas en [backend/app/models/models.py](../../backend/app/models/models.py).

## Diagrama ER

```mermaid
erDiagram
    courses ||--o{ learning_blocks : "1..N"
    courses }o--o| learning_blocks : "root_block_id"
    learning_blocks ||--o{ block_options : "1..N"
    learning_blocks }o--o| video_assets : "video_asset_id"
    learning_blocks }o--o| learning_blocks : "correct_next / incorrect_next / default_next"

    courses {
        uuid id PK
        string title
        text description
        enum status "draft|published|archived"
        uuid root_block_id FK "nullable"
        datetime created_at
        datetime updated_at
    }

    learning_blocks {
        uuid id PK
        uuid course_id FK "ON DELETE CASCADE"
        string title
        text summary
        enum block_type "content|remedial"
        enum status "draft|incomplete|complete|error"
        uuid video_asset_id FK "nullable, ON DELETE SET NULL"
        bool has_question
        text question_text
        bool allow_multiple_correct
        bool is_certification
        uuid correct_next_block_id FK "nullable"
        uuid incorrect_next_block_id FK "nullable"
        uuid default_next_block_id FK "nullable"
        float position_x
        float position_y
        datetime created_at
        datetime updated_at
    }

    block_options {
        uuid id PK
        uuid block_id FK "ON DELETE CASCADE"
        string label
        int order_index
        bool is_correct
        datetime created_at
        datetime updated_at
    }

    video_assets {
        uuid id PK
        string provider "cloudflare_stream"
        string provider_asset_id UK
        string playback_url
        string thumbnail_url
        float duration_seconds
        string title
        json metadata_json
        datetime created_at
        datetime updated_at
    }
```

---

## `courses`

Curso = contenedor de bloques. Tiene un bloque raíz (`root_block_id`) que es el punto de entrada del playback.

| Columna          | Tipo                  | Notas                                                                      |
| ---------------- | --------------------- | -------------------------------------------------------------------------- |
| `id`             | UUID, PK              | Generado en backend (`uuid4`).                                             |
| `title`          | varchar(255), NOT NULL |                                                                            |
| `description`    | text, nullable        |                                                                            |
| `status`         | enum `course_status`  | `draft` (default), `published`, `archived`.                                |
| `root_block_id`  | UUID, FK → `learning_blocks.id`, nullable | Se autoasigna al crear el primer bloque. `use_alter=True` por la dependencia circular. |
| `created_at`     | timestamp             | UTC.                                                                       |
| `updated_at`     | timestamp             | Se actualiza solo (`onupdate`).                                            |

**Cascadas:** al borrar un curso se borran todos sus `learning_blocks` (`cascade="all, delete-orphan"`).

---

## `learning_blocks`

Nodo del grafo. Contiene un video opcional, una pregunta opcional y hasta tres aristas de salida.

| Columna                     | Tipo                         | Notas                                                                  |
| --------------------------- | ---------------------------- | ---------------------------------------------------------------------- |
| `id`                        | UUID, PK                     |                                                                        |
| `course_id`                 | UUID, FK → `courses.id`, NOT NULL | `ON DELETE CASCADE`. Indexado.                                    |
| `title`                     | varchar(255)                 | Default `"Nuevo bloque"`.                                              |
| `summary`                   | text, nullable               | Texto descriptivo opcional.                                            |
| `block_type`                | enum `block_type`            | `content` (default) o `remedial` (bloque de refuerzo).                 |
| `status`                    | enum `block_status`          | `draft` (default), `incomplete`, `complete`, `error`.                  |
| `video_asset_id`            | UUID, FK → `video_assets.id`, nullable | `ON DELETE SET NULL`. `lazy="joined"` en la relación.       |
| `has_question`              | bool                         | Default `true`. Si `false`, el bloque solo reproduce video.            |
| `question_text`             | text, nullable               |                                                                        |
| `allow_multiple_correct`    | bool                         | Default `false`. Si `true`, varias `block_options` pueden ser correctas. |
| `is_certification`          | bool                         | Default `false`. Marca el bloque como checkpoint de certificación.     |
| `correct_next_block_id`     | UUID, FK self, nullable      | Salida cuando la respuesta es correcta.                                |
| `incorrect_next_block_id`   | UUID, FK self, nullable      | Salida cuando es incorrecta (típicamente apunta a un bloque `remedial`). |
| `default_next_block_id`     | UUID, FK self, nullable      | Salida sin pregunta o "continuar".                                     |
| `position_x` / `position_y` | float                        | Posición del nodo en el canvas del editor.                             |
| `created_at` / `updated_at` | timestamp                    |                                                                        |

**Branching:** un bloque sin ninguna `*_next_block_id` se considera *ending*. El backend lo expone como `is_ending: true` en `NavigateBlockResponse`.

**Eliminación:** al borrar un bloque, el endpoint también limpia las referencias entrantes (`correct_next_block_id`, `incorrect_next_block_id`, `default_next_block_id`) en otros bloques del mismo curso, y resetea `courses.root_block_id` si aplica. Ver [backend/app/api/v1/blocks.py:74](../../backend/app/api/v1/blocks.py#L74).

---

## `block_options`

Opciones de respuesta de un bloque-pregunta.

| Columna       | Tipo                  | Notas                                          |
| ------------- | --------------------- | ---------------------------------------------- |
| `id`          | UUID, PK              |                                                |
| `block_id`    | UUID, FK → `learning_blocks.id`, NOT NULL | `ON DELETE CASCADE`. Indexado. |
| `label`       | varchar(500)          | Texto de la opción.                            |
| `order_index` | int                   | Default `0`. Define el orden de presentación.  |
| `is_correct`  | bool                  | Default `false`.                               |
| `created_at` / `updated_at` | timestamp |                                                |

**Reglas:** si `learning_blocks.allow_multiple_correct = false`, debería haber exactamente una opción con `is_correct = true` (validado por `graph_validator`, no por constraint en DB).

---

## `video_assets`

Registro local de un video alojado en un proveedor externo (hoy: Cloudflare Stream).

| Columna              | Tipo               | Notas                                              |
| -------------------- | ------------------ | -------------------------------------------------- |
| `id`                 | UUID, PK           |                                                    |
| `provider`           | varchar(50)        | Default `"cloudflare_stream"`. Permite multi-provider futuro. |
| `provider_asset_id`  | varchar(255), UNIQUE | UID que devuelve Cloudflare.                     |
| `playback_url`       | varchar(1024), nullable | URL HLS/DASH para reproducir.                |
| `thumbnail_url`      | varchar(1024), nullable |                                              |
| `duration_seconds`   | float, nullable    |                                                    |
| `title`              | varchar(255), nullable |                                                |
| `metadata_json`      | json, nullable     | Metadata cruda del provider (incluye `ready_to_stream`). |
| `created_at` / `updated_at` | timestamp   |                                                    |

**Importante:** un `VideoAsset` puede ser referenciado por múltiples `learning_blocks`. El binario en sí vive en Cloudflare; esta tabla guarda solo metadata.

---

## Enums

```text
course_status : draft | published | archived
block_type    : content | remedial
block_status  : draft | incomplete | complete | error
```

---

## Migraciones

- En **dev** las tablas se crean automáticamente al startup (`Base.metadata.create_all` en el lifespan de [backend/app/main.py:16](../../backend/app/main.py#L16)).
- En **prod** se usa Alembic. Ver [backend/alembic/](../../backend/alembic/) y [backend/alembic.ini](../../backend/alembic.ini).
