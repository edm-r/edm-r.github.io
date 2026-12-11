import assert from "node:assert/strict";
import test from "node:test";
import { createGestureTracker } from "./gestures.js";

const openLandmarks = [
    [.50, .76], [.43, .69], [.36, .63], [.29, .57], [.21, .53],
    [.41, .56], [.39, .45], [.38, .36], [.37, .28],
    [.49, .53], [.49, .41], [.49, .32], [.49, .24],
    [.57, .55], [.59, .44], [.60, .36], [.61, .28],
    [.64, .59], [.67, .51], [.69, .45], [.71, .39]
];

function hand({ pose = "relaxed", gap, shift = 0, handedness = "Left" } = {}) {
    const landmarks = openLandmarks.map(([x, y]) => ({ x: x + shift, y, z: 0 }));
    if (pose !== "open") landmarks[20] = { x: .66 + shift, y: .57, z: -.025 };
    if (gap != null) landmarks[4] = { ...landmarks[8], x: landmarks[8].x - gap };
    return { handedness, landmarks };
}

function spin(source, axis, theta) {
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    const landmarks = source.landmarks.map(point => {
        const [x, y, z] = [point.x - .5, .55 - point.y, -point.z];
        const [nx, ny, nz] = axis === "x" ? [x, c * y - s * z, s * y + c * z]
            : axis === "y" ? [c * x + s * z, y, -s * x + c * z]
            : [c * x - s * y, s * x + c * y, z];
        return { x: nx + .5, y: .55 - ny, z: -nz };
    });
    return { ...source, landmarks };
}

test("pinch follows the thumb/index midpoint and uses release hysteresis", () => {
    const tracker = createGestureTracker();
    assert.equal(tracker.update([hand()], 0).mode, "tracking");

    const grabbed = tracker.update([hand({ gap: .04 })], 16);
    assert.equal(grabbed.mode, "grab");
    assert.equal(grabbed.pinchStarted, true);
    assert.equal(grabbed.primary.x, .35);
    assert.equal(grabbed.primary.y, .28);

    const holding = tracker.update([hand({ gap: .09 })], 32);
    assert.equal(holding.pinching, true);
    assert.equal(holding.pinchStarted, false);
    assert.equal(tracker.update([hand({ gap: .13 })], 48).pinchEnded, true);
    assert.equal(tracker.update([hand({ gap: .09 })], 64).pinching, false);
});

test("two hands release a grab, scale incrementally and do not jump on reacquisition", () => {
    const tracker = createGestureTracker();
    const left = hand({ shift: -.20, gap: .03 });
    const right = hand({ shift: .20, handedness: "Right" });
    assert.equal(tracker.update([left], 0).pinching, true);

    const initial = tracker.update([right, left], 20);
    assert.equal(initial.mode, "scale");
    assert.equal(initial.pinchEnded, true);
    assert.equal(initial.scaleFactor, 1);
    assert.ok(initial.primary.x < .25, "keeps the active hand if MediaPipe reorders its output");

    const spread = tracker.update([left, hand({ shift: .24, handedness: "Right" })], 40);
    assert.ok(Math.abs(spread.scaleFactor - 1.10) < 1e-8);
    assert.equal(tracker.update([left], 60).pinching, false);
    assert.equal(tracker.update([left, right], 80).scaleFactor, 1);
    assert.equal(tracker.update([hand({ shift: -.20 })], 100).mode, "tracking");
    assert.equal(tracker.update([left], 120).pinchStarted, true);
    assert.equal(tracker.update([], 140).pinchEnded, true);
    assert.equal(tracker.update([left], 160).pinching, false);
});

test("one shockwave per stable palm opening, including across a dropped frame", () => {
    const tracker = createGestureTracker();
    const open = hand({ pose: "open" });
    assert.equal(tracker.update([open], 0).shockwave, null);
    assert.equal(tracker.update([open], 120).shockwave, null);
    const pulse = tracker.update([open], 140);
    assert.equal(pulse.mode, "shockwave");
    assert.ok(pulse.shockwave);
    assert.equal(tracker.update([open], 600).shockwave, null);
    tracker.update([], 650);
    tracker.update([open], 660);
    assert.equal(tracker.update([open], 900).shockwave, null);

    tracker.update([hand()], 910);
    tracker.update([hand()], 1020);
    tracker.update([open], 1030);
    assert.equal(tracker.update([open], 1170).mode, "shockwave");
});

test("a relaxed wrist reports signed rotation on each Three.js view axis", () => {
    for (const axis of ["x", "y", "z"]) {
        const tracker = createGestureTracker();
        const relaxed = hand();
        assert.equal(tracker.update([relaxed], 0).mode, "tracking");
        assert.equal(tracker.update([spin(relaxed, axis, -0.01)], 16).mode, "tracking");
        const rotated = tracker.update([spin(relaxed, axis, -0.10)], 32);
        assert.equal(rotated.mode, "rotate");
        assert.ok(Math.abs(rotated.rotation[axis] + .10) < 1e-8);
        for (const other of ["x", "y", "z"].filter(candidate => candidate !== axis)) {
            assert.ok(Math.abs(rotated.rotation[other]) < 1e-8);
        }
    }
});

test("reset clears gesture history and incomplete landmarks are ignored", () => {
    const tracker = createGestureTracker();
    assert.equal(tracker.update([null, { landmarks: Array(21) }], 0).mode, "idle");
    assert.equal(tracker.update([hand({ gap: .03 })], 16).pinchStarted, true);
    tracker.reset();
    assert.equal(tracker.update([hand({ gap: .03 })], 32).pinchStarted, true);
});
