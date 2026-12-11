import * as THREE from 'three';

const HAND_EDGES = [
    [0, 1], [1, 2], [2, 3], [3, 4],
    [0, 5], [5, 6], [6, 7], [7, 8],
    [5, 9], [9, 10], [10, 11], [11, 12],
    [9, 13], [13, 14], [14, 15], [15, 16],
    [13, 17], [17, 18], [18, 19], [19, 20], [17, 0]
];
const clamp = THREE.MathUtils.clamp;
const ORIGIN = new THREE.Vector3();
const FOV = 39;

function ringGeometry(radius, count = 110) {
    const vertices = [];
    for (let i = 0; i < count; i++) {
        const angle = i / count * Math.PI * 2;
        vertices.push(new THREE.Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, 0));
    }
    return new THREE.BufferGeometry().setFromPoints(vertices);
}

function makeOrbit(a, b, tilt, depth, color, opacity, dotted = false) {
    const points = [];
    for (let i = 0; i <= 160; i++) {
        const angle = i / 160 * Math.PI * 2;
        const x = Math.cos(angle) * a;
        const y = Math.sin(angle) * b;
        points.push(new THREE.Vector3(
            x * Math.cos(tilt) - y * Math.sin(tilt),
            x * Math.sin(tilt) + y * Math.cos(tilt),
            y * depth
        ));
    }
    const material = dotted
        ? new THREE.LineDashedMaterial({ color, transparent: true, opacity, dashSize: .065, gapSize: .085 })
        : new THREE.LineBasicMaterial({ color, transparent: true, opacity });
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), material);
    if (dotted) line.computeLineDistances();
    return line;
}

function createParticles(scene) {
    let seed = 6293;
    const random = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
    };
    const count = 220;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const base = [];
    const offsets = [];
    const velocity = [];
    const palette = [0x397480, 0x5ca7a4, 0x87e3d2, 0x8c88c6, 0xa48970].map(color => new THREE.Color(color));
    for (let i = 0; i < count; i++) {
        const angle = random() * Math.PI * 2;
        const radius = 1.5 + random() ** .65 * 6.5;
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius * .55 + (random() - .5) * 1.75;
        const z = (random() - .5) * 6 - 1.2;
        base.push(new THREE.Vector3(x, y, z));
        offsets.push(new THREE.Vector3());
        velocity.push(new THREE.Vector3());
        base[i].toArray(positions, i * 3);
        palette[Math.floor(random() * palette.length)].toArray(colors, i * 3);
    }
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', position);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const dust = new THREE.Points(geometry, new THREE.PointsMaterial({
        size: .035, vertexColors: true, transparent: true, opacity: .8, depthWrite: false
    }));
    dust.frustumCulled = false;
    scene.add(dust);
    const impulse = new THREE.Vector3();
    return {
        update(dt, time) {
            const damping = Math.exp(-dt * 2.4);
            for (let i = 0; i < count; i++) {
                offsets[i].addScaledVector(velocity[i], dt);
                offsets[i].multiplyScalar(Math.exp(-dt * .55));
                velocity[i].multiplyScalar(damping);
                positions[3 * i] = base[i].x + offsets[i].x;
                positions[3 * i + 1] = base[i].y + offsets[i].y + Math.sin(time + i * .8) * .046;
                positions[3 * i + 2] = base[i].z + offsets[i].z;
            }
            position.needsUpdate = true;
        },
        push(point) {
            for (let i = 0; i < count; i++) {
                impulse.copy(base[i]).add(offsets[i]).sub(point);
                const distance = impulse.length();
                if (distance < 7) velocity[i].addScaledVector(impulse.normalize(), 6.8 / (1 + distance * .7));
            }
        },
        reset() {
            for (let i = 0; i < count; i++) {
                offsets[i].set(0, 0, 0);
                velocity[i].set(0, 0, 0);
            }
        }
    };
}

export function createSandbox(canvas) {
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 1.65));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(FOV, 1, .05, 120);
    scene.add(new THREE.AmbientLight(0x91c5cd, 1.05));
    const key = new THREE.DirectionalLight(0xb7ffee, 2.7);
    key.position.set(-4, 6, 5);
    const rim = new THREE.DirectionalLight(0x947dff, 2.8);
    rim.position.set(6, 1, -6);
    const fill = new THREE.DirectionalLight(0x176d8e, 1.2);
    fill.position.set(-1, -4, 2);
    scene.add(key, rim, fill);

    const grid = new THREE.GridHelper(16, 32, 0x3e737d, 0x264357);
    grid.position.set(0, -2.05, -.6);
    grid.material.transparent = true;
    grid.material.opacity = .24;
    grid.material.depthWrite = false;
    scene.add(grid);
    scene.add(
        makeOrbit(3.55, .94, .19, -.64, 0x487d8a, .54),
        makeOrbit(3.28, 1.18, -.4, .57, 0x867bbb, .42),
        makeOrbit(3.97, 1.63, .08, .68, 0x5b8590, .37, true),
        makeOrbit(2.5, .61, .57, .74, 0x6daaa6, .28, true)
    );
    const particles = createParticles(scene);

    const hitSurfaces = [];
    const hitProxies = [];
    const surfaces = new Map();
    const proxies = new Map();
    const transparentPickMaterial = new THREE.MeshBasicMaterial({ visible: false });
    const makeFigure = ({ name, geometry, origin, color, emissive, edge, radius, rotation, accent }) => {
        const anchor = new THREE.Group();
        const visual = new THREE.Group();
        anchor.add(visual);
        const material = new THREE.MeshPhysicalMaterial({
            color, emissive, emissiveIntensity: .34, roughness: .34,
            metalness: .41, clearcoat: .36, clearcoatRoughness: .23
        });
        const mesh = new THREE.Mesh(geometry, material);
        const wire = new THREE.LineSegments(
            new THREE.WireframeGeometry(geometry),
            new THREE.LineBasicMaterial({ color: edge, opacity: accent ? .20 : .49, transparent: true })
        );
        wire.scale.setScalar(1.002);
        visual.add(mesh, wire);
        const proxy = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 8), transparentPickMaterial);
        anchor.add(proxy);
        const base = new THREE.Vector3(...origin);
        const angle = new THREE.Euler(...rotation);
        anchor.position.copy(base);
        anchor.quaternion.setFromEuler(angle);
        scene.add(anchor);
        const target = { name, anchor, visual, material, base, angle, radius, velocity: new THREE.Vector3(), free: false };
        hitSurfaces.push(mesh);
        hitProxies.push(proxy);
        surfaces.set(mesh, target);
        proxies.set(proxy, target);
        return target;
    };
    const figures = [
        makeFigure({
            name: 'Nœud orbital', geometry: new THREE.TorusKnotGeometry(.92, .32, 112, 14, 2, 3),
            origin: [0, .035, .12], color: 0x1b8c83, emissive: 0x0b5b54, edge: 0x9bffe7,
            radius: 1.58, rotation: [.37, -.35, -.14], accent: true
        }),
        makeFigure({
            name: 'Prisme violet', geometry: new THREE.IcosahedronGeometry(.64, 0),
            origin: [-2.49, .62, -.08], color: 0x8770bf, emissive: 0x392268, edge: 0xcbb6fb,
            radius: .72, rotation: [.29, .45, .2]
        }),
        makeFigure({
            name: 'Satellite opale', geometry: new THREE.SphereGeometry(.43, 22, 14),
            origin: [2.67, -.49, .46], color: 0xaac8ce, emissive: 0x3e6775, edge: 0xcdf9f9,
            radius: .56, rotation: [.45, .55, -.2], accent: true
        }),
        makeFigure({
            name: 'Cristal ambre', geometry: new THREE.OctahedronGeometry(.39, 0),
            origin: [2, 1.19, -.54], color: 0xce9b51, emissive: 0x775014, edge: 0xffdca2,
            radius: .5, rotation: [.45, .3, -.37]
        })
    ];
    const opalRing = new THREE.LineLoop(ringGeometry(.65, 72), new THREE.LineBasicMaterial({
        color: 0xc0eafa, transparent: true, opacity: .78
    }));
    opalRing.rotation.set(.64, .1, -.28);
    figures[2].visual.add(opalRing);
    const opalRingAlt = new THREE.LineLoop(ringGeometry(.73, 72), new THREE.LineBasicMaterial({
        color: 0x7d9bac, transparent: true, opacity: .32
    }));
    opalRingAlt.rotation.copy(opalRing.rotation);
    figures[2].visual.add(opalRingAlt);
    const ember = new THREE.PointLight(0xf5c071, .9, 3);
    figures[3].anchor.add(ember);

    const halo = new THREE.LineLoop(ringGeometry(1, 90), new THREE.LineBasicMaterial({
        color: 0xbafcea, transparent: true, opacity: .72, depthTest: false, depthWrite: false
    }));
    halo.visible = false;
    halo.renderOrder = 8;
    scene.add(halo);
    const waves = Array.from({ length: 3 }, () => {
        const group = new THREE.Group();
        const materials = [0xa8ffe5, 0x81d0cf].map(color => new THREE.LineBasicMaterial({
            color, transparent: true, depthTest: false, depthWrite: false
        }));
        materials.forEach((material, index) => {
            const ring = new THREE.LineLoop(ringGeometry(index ? .92 : 1), material);
            ring.renderOrder = 9;
            group.add(ring);
        });
        group.visible = false;
        scene.add(group);
        return { group, materials, age: Infinity };
    });
    let nextWave = 0;

    const dotGeometry = new THREE.SphereGeometry(1, 8, 6);
    const handMeshes = [0xa4ffdf, 0xd1bcff].map(color => {
        const group = new THREE.Group();
        const lineData = new Float32Array(HAND_EDGES.length * 6);
        const linePosition = new THREE.BufferAttribute(lineData, 3).setUsage(THREE.DynamicDrawUsage);
        const lineGeometry = new THREE.BufferGeometry().setAttribute('position', linePosition);
        const lines = new THREE.LineSegments(lineGeometry, new THREE.LineBasicMaterial({
            color, transparent: true, opacity: .8, depthTest: false, depthWrite: false
        }));
        lines.frustumCulled = false;
        lines.renderOrder = 10;
        group.add(lines);
        const material = new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false });
        const dots = Array.from({ length: 21 }, () => {
            const dot = new THREE.Mesh(dotGeometry, material);
            dot.renderOrder = 11;
            group.add(dot);
            return dot;
        });
        const cursor = new THREE.LineLoop(ringGeometry(1, 32), new THREE.LineBasicMaterial({
            color, opacity: .86, transparent: true, depthTest: false, depthWrite: false
        }));
        cursor.renderOrder = 12;
        group.add(cursor);
        group.visible = false;
        scene.add(group);
        return { group, dots, linePosition, cursor };
    });

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const forward = new THREE.Vector3();
    const right = new THREE.Vector3();
    const up = new THREE.Vector3();
    const groundPoint = new THREE.Vector3();
    const temp = new THREE.Vector3();
    const impulse = new THREE.Vector3();
    const rotation = new THREE.Quaternion();
    const angles = new THREE.Euler();
    const interactionPlane = new THREE.Plane();
    const grabPlane = new THREE.Plane();
    const grabOffset = new THREE.Vector3();
    const grabGoal = new THREE.Vector3();
    let selected = null;
    let grabbed = null;
    let hands = [];
    let grabDepth = 0;
    let yaw = 0;
    let pitch = .22;
    let roll = 0;
    let distance = 11.6;
    let zoomLevel = 1;
    let width = 0;
    let height = 0;
    let time = 0;
    let lastTimestamp = null;

    function updateCamera(dt, instant = false) {
        const nextWidth = Math.max(1, canvas.clientWidth);
        const nextHeight = Math.max(1, canvas.clientHeight);
        const resized = nextWidth !== width || nextHeight !== height;
        if (resized) {
            width = nextWidth;
            height = nextHeight;
            renderer.setSize(width, height, false);
            camera.aspect = width / height;
            camera.updateProjectionMatrix();
        }
        const fitted = 11.6 * Math.max(1, 1.12 / camera.aspect) * zoomLevel;
        distance = instant || resized ? fitted : THREE.MathUtils.lerp(distance, fitted, 1 - Math.exp(-dt * 9));
        camera.position.set(
            Math.sin(yaw) * Math.cos(pitch) * distance,
            Math.sin(pitch) * distance,
            Math.cos(yaw) * Math.cos(pitch) * distance
        );
        camera.lookAt(ORIGIN);
        camera.rotateZ(roll);
        camera.updateMatrixWorld();
        camera.getWorldDirection(forward);
        right.setFromMatrixColumn(camera.matrixWorld, 0);
        up.setFromMatrixColumn(camera.matrixWorld, 1);
    }

    function setRay(point) {
        pointer.set(point.x * 2 - 1, 1 - point.y * 2);
        raycaster.setFromCamera(pointer, camera);
        return raycaster.ray;
    }

    function updateHands() {
        const baseDepth = distance * .58;
        const spread = Math.tan(THREE.MathUtils.degToRad(FOV * .5));
        handMeshes.forEach(({ group, dots, linePosition, cursor }, index) => {
            const marks = hands[index]?.landmarks;
            group.visible = marks?.length === 21;
            if (!group.visible) return;
            marks.forEach((mark, i) => {
                const depth = baseDepth + clamp((mark.z || 0) * 3.2, -.8, .8);
                const extent = depth * spread;
                dots[i].position.copy(camera.position).addScaledVector(forward, depth)
                    .addScaledVector(right, (mark.x * 2 - 1) * extent * camera.aspect)
                    .addScaledVector(up, (1 - mark.y * 2) * extent);
                dots[i].scale.setScalar(extent * ([4, 8].includes(i) ? .015 : .009));
            });
            for (const [i, [a, b]] of HAND_EDGES.entries()) {
                dots[a].position.toArray(linePosition.array, i * 6);
                dots[b].position.toArray(linePosition.array, i * 6 + 3);
            }
            linePosition.needsUpdate = true;
            cursor.position.copy(dots[4].position).lerp(dots[8].position, .5);
            cursor.scale.setScalar(baseDepth * spread * .034);
            cursor.quaternion.copy(camera.quaternion);
        });
    }

    function setSelection(target) {
        selected = figures.includes(target) ? target : null;
        halo.visible = Boolean(selected);
        for (const figure of figures) figure.material.emissiveIntensity = figure === selected ? .7 : .34;
    }

    function render(timestamp) {
        const dt = lastTimestamp === null ? 0 : clamp((timestamp - lastTimestamp) / 1000, 0, .05);
        lastTimestamp = timestamp;
        time += dt;
        updateCamera(dt);
        const damping = Math.exp(-dt * 2.6);
        figures.forEach((target, i) => {
            if (target === grabbed) {
                target.anchor.position.lerp(grabGoal, 1 - Math.exp(-dt * 18));
            } else if (target.free) {
                target.anchor.position.addScaledVector(target.velocity, dt);
                target.anchor.position.clampLength(0, 5.3);
                target.velocity.multiplyScalar(damping);
            } else {
                target.anchor.position.y = target.base.y + Math.sin(time * 1.48 + i * 2.3) * .105;
            }
            if (target !== grabbed && target !== selected) {
                target.visual.rotation.y += dt * (.15 + i * .045);
                target.visual.rotation.z += dt * (i === 0 ? .09 : .12);
            }
        });
        if (selected) {
            halo.position.copy(selected.anchor.position).addScaledVector(forward, -selected.radius * .3);
            halo.quaternion.copy(camera.quaternion);
            halo.scale.setScalar(selected.radius * selected.anchor.scale.x * (grabbed ? 1.04 : 1.12));
            halo.material.opacity = grabbed ? .94 : .55;
        }
        for (const { group, materials, age } of waves) {
            if (!group.visible) continue;
            const progress = age / .78;
            group.scale.setScalar(.2 + 5.1 * (1 - (1 - progress) ** 2));
            materials.forEach((material, i) => { material.opacity = (1 - progress) ** 2 * (i ? .48 : .95); });
        }
        for (const wave of waves) {
            wave.age += dt;
            if (wave.age > .78) wave.group.visible = false;
        }
        particles.update(dt, time);
        updateHands();
        renderer.render(scene, camera);
    }

    function pick(point) {
        if (!point) return null;
        setRay(point);
        scene.updateMatrixWorld(true);
        const surface = raycaster.intersectObjects(hitSurfaces, false)[0];
        if (surface) return surfaces.get(surface.object);
        const proxy = raycaster.intersectObjects(hitProxies, false)[0];
        return proxy ? proxies.get(proxy.object) : null;
    }

    function beginGrab(target, point) {
        if (!target || !point) return;
        setSelection(target);
        grabPlane.setFromNormalAndCoplanarPoint(forward, target.anchor.position);
        if (!setRay(point).intersectPlane(grabPlane, temp)) return;
        grabOffset.copy(target.anchor.position).sub(temp);
        grabGoal.copy(target.anchor.position);
        grabDepth = point.z || 0;
        target.velocity.set(0, 0, 0);
        target.free = true;
        grabbed = target;
    }

    function moveGrab(target, point) {
        if (!target || target !== grabbed || !point) return;
        if (!setRay(point).intersectPlane(grabPlane, temp)) return;
        const depthShift = clamp(((point.z || 0) - grabDepth) * 4, -.7, .7);
        grabGoal.copy(temp).add(grabOffset).addScaledVector(forward, depthShift).clampLength(0, 5.3);
    }

    function endGrab(target) {
        if (target === grabbed) grabbed = null;
    }

    function rotate(target, delta) {
        if (!delta) return;
        const x = clamp(delta.x || 0, -.2, .2);
        const y = clamp(delta.y || 0, -.2, .2);
        const z = clamp(delta.z || 0, -.2, .2);
        if (target) {
            rotation.setFromEuler(angles.set(x, y, z));
            target.anchor.quaternion.multiply(rotation).normalize();
        } else {
            pitch = clamp(pitch + x, -.85, .85);
            yaw -= y;
            roll = clamp(roll - z, -.35, .35);
        }
    }

    function scale(target, factor) {
        if (!target || !Number.isFinite(factor) || factor <= 0) return;
        target.anchor.scale.setScalar(clamp(target.anchor.scale.x * factor, .42, 2.1));
    }

    function zoom(factor) {
        if (!Number.isFinite(factor) || factor <= 0) return;
        zoomLevel = clamp(zoomLevel / factor, .62, 1.68);
    }

    function shockwave(point) {
        if (!point) return;
        interactionPlane.setFromNormalAndCoplanarPoint(forward, ORIGIN);
        if (!setRay(point).intersectPlane(interactionPlane, groundPoint)) return;
        const wave = waves[nextWave];
        nextWave = (nextWave + 1) % waves.length;
        wave.age = 0;
        wave.group.position.copy(groundPoint).addScaledVector(forward, -.03);
        wave.group.quaternion.copy(camera.quaternion);
        wave.group.visible = true;
        particles.push(groundPoint);
        for (const target of figures) {
            if (target === grabbed) continue;
            impulse.copy(target.anchor.position).sub(groundPoint);
            const length = impulse.length();
            if (length < .09) impulse.copy(up).addScaledVector(right, .24);
            target.velocity.addScaledVector(impulse.normalize(), 3.8 / (1 + length * .53));
            target.free = true;
        }
    }

    function reset() {
        grabbed = null;
        setSelection(null);
        yaw = 0;
        pitch = .22;
        roll = 0;
        zoomLevel = 1;
        time = 0;
        for (const target of figures) {
            target.anchor.position.copy(target.base);
            target.anchor.quaternion.setFromEuler(target.angle);
            target.anchor.scale.setScalar(1);
            target.visual.rotation.set(0, 0, 0);
            target.velocity.set(0, 0, 0);
            target.free = false;
        }
        particles.reset();
        for (const { group } of waves) group.visible = false;
        updateCamera(0, true);
    }

    updateCamera(0, true);
    return {
        render, setHands: nextHands => { hands = nextHands; }, pick, beginGrab, moveGrab, endGrab,
        rotate, scale, zoom, shockwave, reset, setSelection,
        pickNext: target => figures[(figures.indexOf(target) + 1) % figures.length],
        getTargetLabel: target => target?.name || ''
    };
}
