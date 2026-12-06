"""
Virtual AI Blackboard — Desktop OpenCV + MediaPipe Hand Tracking Prototype
Controls:
  - Index finger up only  -> Draw on canvas
  - Index + Middle up     -> Select ink color / Eraser from top bar
  - Open palm (all 5 up)  -> Clear / Wipe mode (hover over Clear button)
  - 's' key               -> Save annotated whiteboard as PNG
  - 'q' / ESC             -> Quit
"""

import time
import cv2
import mediapipe as mp
import numpy as np

PALETTE = [
    ("LIME", (60, 245, 200)),      # #c8f53c in BGR
    ("AMBER", (117, 179, 216)),    # #d8b375 in BGR
    ("WHITE", (234, 241, 244)),    # #f4f1ea in BGR
    ("ERASER", (0, 0, 0)),
]


def fingers_up(landmarks):
    tips = [4, 8, 12, 16, 20]
    pips = [3, 6, 10, 14, 18]
    up = [landmarks[tips[0]].x < landmarks[pips[0]].x]
    for i in range(1, 5):
        up.append(landmarks[tips[i]].y < landmarks[pips[i]].y)
    return up


def main():
    cap = cv2.VideoCapture(0)
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, 1280)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)

    mp_hands = mp.solutions.hands
    hands = mp_hands.Hands(
        max_num_hands=1,
        min_detection_confidence=0.7,
        min_tracking_confidence=0.7,
    )

    canvas = None
    prev_x, prev_y = 0, 0
    active_color = PALETTE[0][1]
    eraser_mode = False

    while cap.isOpened():
        ok, frame = cap.read()
        if not ok:
            break

        frame = cv2.flip(frame, 1)
        h, w, _ = frame.shape
        if canvas is None:
            canvas = np.zeros((h, w, 3), dtype=np.uint8)

        # Draw top palette bar
        box_w = w // (len(PALETTE) + 1)
        for idx, (label, bgr) in enumerate(PALETTE):
            x1 = idx * box_w + 12
            x2 = (idx + 1) * box_w - 12
            cv2.rectangle(frame, (x1, 12), (x2, 74), bgr if label != "ERASER" else (40, 40, 40), -1)
            cv2.putText(frame, label, (x1 + 16, 50), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (10, 10, 10) if label != "ERASER" else (240, 240, 240), 2)

        clear_x1 = len(PALETTE) * box_w + 12
        clear_x2 = (len(PALETTE) + 1) * box_w - 12
        cv2.rectangle(frame, (clear_x1, 12), (clear_x2, 74), (35, 35, 60), -1)
        cv2.putText(frame, "CLEAR", (clear_x1 + 16, 50), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (255, 255, 255), 2)

        rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        results = hands.process(rgb)

        if results.multi_hand_landmarks:
            lm = results.multi_hand_landmarks[0].landmark
            ix, iy = int(lm[8].x * w), int(lm[8].y * h)
            up = fingers_up(lm)

            # Selection mode: index + middle up
            if up[1] and up[2] and not up[3]:
                prev_x, prev_y = 0, 0
                cv2.circle(frame, (ix, iy), 14, (200, 245, 60), 2)
                if iy < 82:
                    if clear_x1 <= ix <= clear_x2:
                        canvas[:] = 0
                    else:
                        idx = min(ix // box_w, len(PALETTE) - 1)
                        label, bgr = PALETTE[idx]
                        eraser_mode = label == "ERASER"
                        active_color = bgr

            # Draw mode: index up, middle down
            elif up[1] and not up[2]:
                cv2.circle(frame, (ix, iy), 10, active_color if not eraser_mode else (255, 255, 255), -1)
                if prev_x == 0 and prev_y == 0:
                    prev_x, prev_y = ix, iy
                thickness = 38 if eraser_mode else 7
                # Smooth midpoint interpolation
                mid_x, mid_y = (prev_x + ix) // 2, (prev_y + iy) // 2
                cv2.line(canvas, (prev_x, prev_y), (mid_x, mid_y), active_color, thickness)
                cv2.line(canvas, (mid_x, mid_y), (ix, iy), active_color, thickness)
                prev_x, prev_y = ix, iy
            else:
                prev_x, prev_y = 0, 0
        else:
            prev_x, prev_y = 0, 0

        gray = cv2.cvtColor(canvas, cv2.COLOR_BGR2GRAY)
        _, inv = cv2.threshold(gray, 20, 255, cv2.THRESH_BINARY_INV)
        inv_bgr = cv2.cvtColor(inv, cv2.COLOR_GRAY2BGR)
        blended = cv2.bitwise_and(frame, inv_bgr)
        blended = cv2.bitwise_or(blended, canvas)

        cv2.imshow("Virtual AI Blackboard", blended)
        key = cv2.waitKey(1) & 0xFF
        if key == ord("s"):
            cv2.imwrite(f"blackboard_{int(time.time())}.png", canvas)
        elif key in (ord("q"), 27):
            break

    cap.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
