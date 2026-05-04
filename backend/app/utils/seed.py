"""
Seed script — creates a sample course with blocks for testing.
Run: python -m app.utils.seed
"""
import asyncio
from app.db.session import async_session, engine, Base
from app.models.models import Course, LearningBlock, BlockOption, VideoAsset, BlockType, CourseStatus


async def seed():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with async_session() as db:
        # Create demo video assets
        video1 = VideoAsset(
            provider="demo",
            provider_asset_id="demo-video-001",
            playback_url="https://customer-abc.cloudflarestream.com/demo/manifest/video.m3u8",
            duration_seconds=260,
            title="Introducción a la suma",
        )
        video2 = VideoAsset(
            provider="demo",
            provider_asset_id="demo-video-002",
            playback_url="https://customer-abc.cloudflarestream.com/demo2/manifest/video.m3u8",
            duration_seconds=180,
            title="Práctica de sumas",
        )
        video3 = VideoAsset(
            provider="demo",
            provider_asset_id="demo-video-003",
            playback_url="https://customer-abc.cloudflarestream.com/demo3/manifest/video.m3u8",
            duration_seconds=200,
            title="Repaso de conceptos",
        )
        db.add_all([video1, video2, video3])
        await db.flush()

        # Create course
        course = Course(
            title="Matemáticas Básicas: Suma",
            description="Un recorrido interactivo para aprender a sumar.",
            status=CourseStatus.draft,
        )
        db.add(course)
        await db.flush()

        # Block 1: Intro (content)
        b1 = LearningBlock(
            course_id=course.id,
            title="Introducción a la suma",
            summary="Explicación de qué es la suma y para qué sirve.",
            block_type=BlockType.content,
            video_asset_id=video1.id,
            has_question=True,
            question_text="¿Qué es la suma?",
            position_x=300, position_y=50,
        )
        db.add(b1)
        await db.flush()

        # Block 2: Práctica (content, certification)
        b2 = LearningBlock(
            course_id=course.id,
            title="¿Cuánto es 3 + 4?",
            summary="Evaluación de suma simple.",
            block_type=BlockType.content,
            video_asset_id=video2.id,
            has_question=True,
            question_text="¿Cuánto es 3 + 4?",
            is_certification=True,
            position_x=300, position_y=320,
        )
        db.add(b2)
        await db.flush()

        # Block 3: Siguiente correcto (content)
        b3 = LearningBlock(
            course_id=course.id,
            title="¡Muy bien! Seguimos",
            summary="Avanzamos a sumas más complejas.",
            block_type=BlockType.content,
            video_asset_id=video2.id,
            has_question=True,
            question_text="¿Cuánto es 5 + 8?",
            position_x=100, position_y=600,
        )
        db.add(b3)
        await db.flush()

        # Block 4: Refuerzo (remedial)
        b4 = LearningBlock(
            course_id=course.id,
            title="Repasemos la suma",
            summary="Explicación adicional para reforzar.",
            block_type=BlockType.remedial,
            video_asset_id=video3.id,
            has_question=True,
            question_text="Después de repasar, ¿cuánto es 3 + 4?",
            position_x=500, position_y=600,
        )
        db.add(b4)
        await db.flush()

        # Set connections
        b1.correct_next_block_id = b2.id
        b1.incorrect_next_block_id = b4.id
        b2.correct_next_block_id = b3.id
        b2.incorrect_next_block_id = b4.id
        b4.correct_next_block_id = b2.id
        b4.incorrect_next_block_id = b4.id  # Loop back to itself

        # Set root
        course.root_block_id = b1.id

        # Add options
        for block, opts_data in [
            (b1, [
                ("Una operación para juntar cantidades", True),
                ("Una operación para dividir", False),
                ("Un tipo de resta", False),
            ]),
            (b2, [
                ("5", False),
                ("7", True),
                ("6", False),
                ("8", False),
            ]),
            (b3, [
                ("13", True),
                ("12", False),
                ("14", False),
            ]),
            (b4, [
                ("7", True),
                ("6", False),
                ("8", False),
            ]),
        ]:
            for i, (label, correct) in enumerate(opts_data):
                db.add(BlockOption(block_id=block.id, label=label, order_index=i, is_correct=correct))

        await db.commit()
        print(f"✅ Curso creado: {course.title} (ID: {course.id})")
        print(f"   → 4 bloques, videos demo, opciones de respuesta")
        print(f"   → Bloque b2 marcado como certificación")
        print(f"   → Root block: {b1.title}")


if __name__ == "__main__":
    asyncio.run(seed())
