"""Render proof frames, the transparent website plate, or the ten-second screening copy."""
import argparse
from pathlib import Path
import sys

import bpy


def render():
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=("proof", "web", "screening"))
    parser.add_argument("output", type=Path)
    options = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    target = options.output.resolve()
    s = bpy.context.scene
    r = s.render
    if options.mode == "proof":
        target.mkdir(parents=True, exist_ok=True)
        r.resolution_percentage = 43
        s.eevee.taa_render_samples = 8
        r.image_settings.file_format = "PNG"
        for frame in [1, 60, 90, 110, 140, 174, 240]:
            s.frame_set(frame)
            r.filepath = str(target / f"f{frame:03}.png")
            bpy.ops.render.render(write_still=True)
        return

    # The live page provides the paper (including dark mode) and responsive title.
    # Only the physical stationery and its feathered contact shadows go in the film.
    web = options.mode == "web"
    bpy.data.collections["07 · Master paper and closing type"].hide_render = web
    r.film_transparent = web
    r.resolution_x, r.resolution_y, r.resolution_percentage = 1280, 720, 100
    s.eevee.taa_render_samples, s.eevee.shadow_ray_count = 12, 2
    r.threads_mode, r.threads = 'FIXED', 6
    r.image_settings.media_type = "VIDEO"
    r.image_settings.file_format = "FFMPEG"
    r.ffmpeg.format, r.ffmpeg.codec = "WEBM", "WEBM"
    r.image_settings.color_mode = "RGBA" if web else "RGB"
    r.ffmpeg.audio_codec = "NONE"
    r.ffmpeg.constant_rate_factor = "HIGH"
    r.ffmpeg.gopsize = 12  # Short GOP for backwards scrubbing in the review player.
    r.ffmpeg.ffmpeg_preset = "GOOD"
    s.frame_start, s.frame_end = 1, 181 if web else 240
    r.use_file_extension = True
    target.parent.mkdir(parents=True, exist_ok=True)
    r.filepath = str(target)
    bpy.ops.render.render(animation=True)
    print(f"{options.mode.upper()}: {target}", flush=True)


render()
