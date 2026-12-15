"""Generate clean sample test images & a short synthetic road video for local verification."""

from __future__ import annotations

from pathlib import Path
import cv2
import numpy as np


OUT_DIR = Path(__file__).resolve().parent


def create_sample_plate_image() -> Path:
    img = np.full((360, 640, 3), (38, 45, 58), dtype=np.uint8)
    # Simulated rear of a car
    cv2.rectangle(img, (110, 40), (530, 310), (70, 95, 130), -1)
    cv2.rectangle(img, (150, 70), (490, 155), (30, 38, 48), -1)  # rear window
    # Taillights
    cv2.rectangle(img, (120, 175), (175, 215), (35, 35, 220), -1)
    cv2.rectangle(img, (465, 175), (520, 215), (35, 35, 220), -1)
    # License plate rectangle (high-contrast white plate with crisp black characters)
    cv2.rectangle(img, (215, 200), (425, 260), (242, 245, 248), -1)
    cv2.rectangle(img, (215, 200), (425, 260), (25, 25, 25), 3)
    cv2.putText(
        img,
        "MH12AB1234",
        (228, 242),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.9,
        (15, 15, 15),
        3,
        cv2.LINE_AA,
    )
    out = OUT_DIR / "sample_plate_mh12ab1234.jpg"
    cv2.imwrite(str(out), img)
    return out


def create_unreadable_plate_image() -> Path:
    img = np.full((240, 420, 3), (50, 55, 65), dtype=np.uint8)
    cv2.rectangle(img, (120, 90), (300, 145), (175, 175, 175), -1)
    # Heavy blur + noise so EasyOCR cannot reliably read it -> tests "Not Recognized"
    noise = np.random.default_rng(42).integers(-25, 25, img.shape, dtype=np.int16)
    noisy = np.clip(img.astype(np.int16) + noise, 0, 255).astype(np.uint8)
    blurred = cv2.GaussianBlur(noisy, (19, 19), 0)
    out = OUT_DIR / "sample_unreadable_plate.jpg"
    cv2.imwrite(str(out), blurred)
    return out


def create_sample_road_video() -> Path:
    out = OUT_DIR / "sample_road_test.mp4"
    width, height = 640, 360
    fps = 15.0
    writer = cv2.VideoWriter(str(out), cv2.VideoWriter_fourcc(*"mp4v"), fps, (width, height))
    for i in range(45):
        frame = np.full((height, width, 3), (45, 52, 62), dtype=np.uint8)
        # Road surface & lane markings
        cv2.rectangle(frame, (0, 150), (width, height), (55, 58, 64), -1)
        for dx in range(0, width, 70):
            cv2.rectangle(frame, (dx, 248), (dx + 35, 256), (220, 220, 220), -1)
        # Moving vehicle rectangle
        x1 = min(460, 40 + i * 10)
        cv2.rectangle(frame, (x1, 180), (x1 + 120, 245), (180, 110, 40), -1)
        cv2.rectangle(frame, (x1 + 18, 188), (x1 + 98, 210), (30, 38, 48), -1)
        writer.write(frame)
    writer.release()
    return out


if __name__ == "__main__":
    p1 = create_sample_plate_image()
    p2 = create_unreadable_plate_image()
    p3 = create_sample_road_video()
    print(f"Generated sample inputs:\n- {p1}\n- {p2}\n- {p3}")
