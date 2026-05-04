# Diagramas de secuencia

Tres flujos clave: **upload de video**, **autoría de bloques** y **playback**.

---

## 1. Upload de video (direct-to-Cloudflare)

El binario del video **nunca** pasa por el backend. El backend solo intermedia para pedir una URL de upload firmada y, al final, registrar el asset.

```mermaid
sequenceDiagram
    autonumber
    actor Autor
    participant FE as Frontend
    participant BE as Backend
    participant CF as Cloudflare Stream
    participant DB as PostgreSQL

    Autor->>FE: Selecciona archivo de video
    FE->>BE: POST /api/v1/videos/request-upload<br/>{filename, max_duration_seconds}
    BE->>CF: POST /direct_upload (API token)
    CF-->>BE: {uid, uploadURL}
    BE-->>FE: {uid, upload_url}

    Note over FE,CF: El binario va directo<br/>sin pasar por el backend
    FE->>CF: PUT upload_url (multipart, archivo binario)
    CF-->>FE: 200 OK

    FE->>BE: POST /api/v1/videos/{uid}/confirm
    BE->>CF: GET /stream/{uid}
    CF-->>BE: {playback_url, thumbnail, duration, ready_to_stream}
    BE->>DB: INSERT video_assets
    DB-->>BE: VideoAsset
    BE-->>FE: {video_asset, ready_to_stream}

    opt Polling si no está listo
        loop hasta ready_to_stream=true
            FE->>BE: GET /api/v1/videos/{uid}/status
            BE->>CF: GET /stream/{uid}
            CF-->>BE: estado actualizado
            BE->>DB: UPDATE video_assets (si cambió)
            BE-->>FE: {ready_to_stream, duration, urls}
        end
    end

    Autor->>FE: Asocia video al bloque
    FE->>BE: PATCH /api/v1/courses/{cid}/blocks/{bid}<br/>{video_asset_id}
    BE->>DB: UPDATE learning_blocks
    BE-->>FE: bloque actualizado
```

---

## 2. Autoría: crear curso, bloques y conectar el grafo

Flujo típico del autor: crea un curso, agrega bloques, los conecta y valida antes de publicar.

```mermaid
sequenceDiagram
    autonumber
    actor Autor
    participant FE as Frontend
    participant BE as Backend
    participant DB as PostgreSQL

    Autor->>FE: Crear curso nuevo
    FE->>BE: POST /api/v1/courses {title, description}
    BE->>DB: INSERT courses (status=draft)
    BE-->>FE: CourseResponse

    Autor->>FE: Agrega primer bloque
    FE->>BE: POST /api/v1/courses/{cid}/blocks<br/>{title, question_text, options[]}
    BE->>DB: INSERT learning_blocks + block_options
    BE->>DB: UPDATE courses SET root_block_id<br/>(autopromueve primer bloque a raíz)
    BE-->>FE: LearningBlockResponse

    loop Más bloques
        Autor->>FE: Agrega bloque
        FE->>BE: POST /api/v1/courses/{cid}/blocks
        BE->>DB: INSERT
        BE-->>FE: bloque
    end

    Autor->>FE: Conecta bloque A → B (rama "correcto")
    FE->>BE: PATCH /api/v1/courses/{cid}/blocks/{A}<br/>{correct_next_block_id: B}
    BE->>DB: UPDATE learning_blocks
    BE-->>FE: bloque actualizado

    Autor->>FE: Reordena nodos en el canvas
    FE->>BE: PUT /api/v1/courses/{cid}/blocks/positions<br/>{positions: [{id, x, y}, ...]}
    BE->>DB: UPDATE batch (position_x, position_y)
    BE-->>FE: 204

    Autor->>FE: "Validar curso"
    FE->>BE: GET /api/v1/courses/{cid}/graph/validate
    BE->>DB: SELECT bloques + opciones
    BE->>BE: graph_validator.validate_course_graph()
    BE-->>FE: {is_valid, issues[]}

    Autor->>FE: Publicar
    FE->>BE: PATCH /api/v1/courses/{cid} {status: "published"}
    BE->>DB: UPDATE courses
    BE-->>FE: CourseResponse
```

---

## 3. Playback (consumo desde el reproductor externo)

El servicio de playback consume el grafo y navega bloque a bloque, con preload del próximo paso para que la transición sea instantánea.

```mermaid
sequenceDiagram
    autonumber
    actor Alumno
    participant Player as Playback Service
    participant BE as Backend
    participant DB as PostgreSQL
    participant CDN as Cloudflare CDN

    Alumno->>Player: Inicia curso {course_id}

    alt Estrategia A — bulk fetch
        Player->>BE: GET /api/v1/courses/{cid}/graph/playback
        BE->>DB: SELECT curso + bloques + opciones + video_assets
        BE-->>Player: CourseGraphPlayback (todo el grafo)
    else Estrategia B — navegación incremental
        Player->>BE: GET /api/v1/courses/{cid}/graph/navigate/start
        BE->>DB: SELECT root + bloques relacionados
        BE-->>Player: NavigateBlockResponse<br/>(bloque actual + preload del próximo)
    end

    Player->>CDN: GET playback_url (HLS/DASH)
    CDN-->>Player: stream del video
    Player-->>Alumno: reproduce video

    Alumno->>Player: Responde pregunta

    alt Respuesta correcta
        Player->>BE: GET /graph/navigate/{correct_next_block_id}
    else Respuesta incorrecta
        Player->>BE: GET /graph/navigate/{incorrect_next_block_id}
    else Sin pregunta / continuar
        Player->>BE: GET /graph/navigate/{default_next_block_id}
    end

    BE->>DB: SELECT siguiente bloque
    BE-->>Player: NavigateBlockResponse (con preload del próximo)

    Note over Player,CDN: Preload permite que el<br/>siguiente video empiece sin lag

    opt is_ending=true
        Player-->>Alumno: Curso finalizado
    end
```
