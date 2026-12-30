import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { money, reducedMotion, type Geo } from '../data';

export type Reading = { rent: number; change: number | null } | null;

type Props = {
  geo: Geo;
  values: Record<string, Reading>;
  names: Record<string, string>;
  ceiling: number;
  picked: string;
  /** Median asking rent of the campus listings, only for the current month. */
  campusRent: number | null;
  focus: boolean;
  onPick: (code: string) => void;
};

const WIDTH = 10;
const TALLEST = 2.6;
const SLAB = 0.14;
const HOME = { turn: -0.2, pitch: 0.82 };
const CORE = ['53703', '53715', '53726', '53713'];

/** A pillar one unit tall, shaded from its foot to its top. */
function pillarShape(foot: string, top: string) {
  const geometry = new THREE.CylinderGeometry(0.11, 0.11, 1, 28).rotateX(Math.PI / 2).translate(0, 0, 0.5);
  const low = new THREE.Color(foot);
  const high = new THREE.Color(top);
  const height = geometry.getAttribute('position');
  const colors = Array.from({ length: height.count }, (_, i) => low.clone().lerp(high, height.getZ(i)).toArray()).flat();
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

/** A color from the list in styles.css, so the map and the page share one palette. */
const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();

/** Orange where rent fell over the year, pale where flat, violet where it rose. */
function tint(change: number | null | undefined) {
  if (change === null || change === undefined) return new THREE.Color(token('line'));
  const flat = new THREE.Color(token('day'));
  if (change < 0) return flat.lerp(new THREE.Color(token('sun-soft')), Math.min(1, -change / 3));
  return flat.lerp(new THREE.Color(token('shade')), Math.min(1, change / 5));
}

const inside = ([x, y]: THREE.Vector2Tuple, ring: THREE.Vector2Tuple[]) =>
  ring.reduce((hit, [x1, y1], i) => {
    const [x2, y2] = ring[(i + ring.length - 1) % ring.length];
    return (y1 > y) !== (y2 > y) && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1 ? !hit : hit;
  }, false);

const area = (ring: THREE.Vector2Tuple[]) =>
  Math.abs(ring.reduce((sum, [x, y], i) => sum + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y, 0)) / 2;

const middle = (ring: THREE.Vector2Tuple[]) => {
  let twice = 0;
  let cx = 0;
  let cy = 0;
  ring.forEach(([x1, y1], i) => {
    const [x2, y2] = ring[(i + 1) % ring.length];
    const cross = x1 * y2 - x2 * y1;
    twice += cross;
    cx += (x1 + x2) * cross;
    cy += (y1 + y2) * cross;
  });
  return new THREE.Vector2(cx / (3 * twice), cy / (3 * twice));
};

/** Rings inside a bigger ring are holes; every other ring is its own piece of land. */
function toShapes(rings: THREE.Vector2Tuple[][]) {
  const sorted = [...rings].sort((a, b) => area(b) - area(a));
  const outers: { ring: THREE.Vector2Tuple[]; shape: THREE.Shape }[] = [];
  const path = (ring: THREE.Vector2Tuple[]) => ring.map(([x, y]) => new THREE.Vector2(x, y));
  for (const ring of sorted) {
    const parent = outers.find((o) => ring.every((p) => inside(p, o.ring)));
    if (parent) parent.shape.holes.push(new THREE.Path(path(ring)));
    else outers.push({ ring, shape: new THREE.Shape(path(ring)) });
  }
  return outers.map((o) => o.shape);
}

export default function Relief(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const redraw = useRef(() => {});

  useEffect(() => {
    const box = host.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      box.textContent = 'The 3D map needs WebGL. The list beside it has every number.';
      return;
    }
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    box.append(renderer.domElement);

    const { geo, names } = latest.current;
    const all = Object.values(geo.zips).flat(2);
    const lons = all.map((p) => p[0]);
    const lats = all.map((p) => p[1]);
    const lon = (Math.min(...lons) + Math.max(...lons)) / 2;
    const lat = (Math.min(...lats) + Math.max(...lats)) / 2;
    const squeeze = Math.cos((lat * Math.PI) / 180);
    const scale = WIDTH / ((Math.max(...lons) - Math.min(...lons)) * squeeze);
    const flat = (ring: number[][]): THREE.Vector2Tuple[] =>
      ring.slice(0, -1).map(([x, y]) => [(x - lon) * squeeze * scale, (y - lat) * scale]);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(22, 1, 1, 200);
    camera.up.set(0, 0, 1);
    scene.add(new THREE.HemisphereLight(token('card'), token('shade-soft'), 2.75));
    const sun = new THREE.DirectionalLight(token('card'), 1.6);
    sun.position.set(-7, -4, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.radius = 5;
    sun.shadow.normalBias = 0.02;
    Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
    scene.add(sun);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ color: token('ink'), opacity: 0.16 }));
    floor.receiveShadow = true;
    scene.add(floor);

    const lakes = Object.entries(geo.lakes).map(([name, rings]) => ({ name, rings: rings.map(flat) }));
    const water = new THREE.MeshLambertMaterial({ color: token('lake') });
    for (const { rings } of lakes) {
      const mesh = new THREE.Mesh(new THREE.ShapeGeometry(toShapes(rings)), water);
      mesh.position.z = 0.02;
      mesh.receiveShadow = true;
      scene.add(mesh);
      for (const ring of rings) {
        const shore = new THREE.LineLoop(
          new THREE.BufferGeometry().setFromPoints(ring.map(([x, y]) => new THREE.Vector3(x, y, 0.03))),
          new THREE.LineBasicMaterial({ color: token('card') }),
        );
        scene.add(shore);
      }
    }

    const campusRings = geo.campus.map(flat);
    const campusShape = new THREE.ExtrudeGeometry(toShapes(campusRings), { depth: SLAB + 0.035, bevelEnabled: false });
    const campus = new THREE.Mesh(campusShape, new THREE.MeshLambertMaterial({ color: token('shade-deep') }));
    campus.receiveShadow = true;
    campus.userData.code = 'campus';
    campus.add(new THREE.LineSegments(new THREE.EdgesGeometry(campusShape, 40), new THREE.LineBasicMaterial({ color: token('card') })));
    scene.add(campus);

    const tag = (text: string, className: string) => {
      const element = document.createElement('span');
      element.className = className;
      element.textContent = text;
      box.append(element);
      return element;
    };
    const lakeTags = lakes
      .filter(({ name }) => name === 'Mendota Lk' || name === 'Monona Lk')
      .map(({ name, rings }) => ({ at: middle(rings[0]), element: tag(`Lake ${name.replace(' Lk', '')}`, 'relief-lake') }));
    const campusTag = { at: middle(campusRings[0]), element: tag('', 'relief-campus') };

    const amber = pillarShape(token('sun-deep'), token('sun'));
    const ink = pillarShape(token('ink'), token('shade'));
    const collar = new THREE.RingGeometry(0.135, 0.19, 32);
    const blocks = Object.entries(geo.zips).map(([code, raw]) => {
      const rings = raw.map(flat);
      // a lake lying wholly inside a ZIP is cut out of its block, so the water shows
      const holes = lakes.flatMap((l) => l.rings.filter((r) => r.every((p) => rings.some((ring) => inside(p, ring)))));
      const geometry = new THREE.ExtrudeGeometry(toShapes([...rings, ...holes]), { depth: SLAB, bevelEnabled: false });
      const top = new THREE.MeshLambertMaterial();
      const side = new THREE.MeshLambertMaterial();
      const mesh = new THREE.Mesh(geometry, [top, side]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.code = code;
      const rim = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 40), new THREE.LineBasicMaterial({ color: token('card') }));
      mesh.add(rim);
      scene.add(mesh);
      const main = rings.reduce((a, b) => (area(b) > area(a) ? b : a));
      const at = middle(main);
      const pillar = new THREE.Mesh(amber, new THREE.MeshLambertMaterial({ vertexColors: true }));
      const ring = new THREE.Mesh(collar, new THREE.MeshBasicMaterial({ color: token('card') }));
      ring.position.z = 0.006;
      pillar.add(ring);
      pillar.position.set(at.x, at.y, SLAB);
      pillar.scale.z = 0.001;
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      pillar.userData.code = code;
      scene.add(pillar);
      return {
        code,
        mesh,
        top,
        side,
        rim,
        pillar,
        rings,
        corners: rings.flat(),
        at,
        height: 0,
        color: tint(null),
        element: tag('', 'relief-tag'),
      };
    });

    // a label is as good a target as the place it names
    const choose = (code: string) => {
      if (latest.current.values[code] || (code === 'campus' && latest.current.campusRent !== null)) latest.current.onPick(code);
    };
    campusTag.element.onclick = () => choose('campus');
    for (const b of blocks) b.element.onclick = () => choose(b.code);

    const still = reducedMotion();
    const view = { turn: still ? HOME.turn : -0.75, pitch: still ? HOME.pitch : 1.5, zoom: 0 };
    const aim = { ...HOME };
    // blocks under the campus, which rides up with them
    const under = blocks.filter((b) => campusRings[0].some((p) => b.rings.some((ring) => inside(p, ring))));
    let over = '';
    let frame = 0;
    let visible = false;
    let started = 0;
    let previous = 0;

    const spot = new THREE.Vector3();
    const toScreen = (x: number, y: number, z: number) => {
      spot.set(x, y, z).project(camera);
      return [((spot.x + 1) / 2) * box.clientWidth, ((1 - spot.y) / 2) * box.clientHeight] as const;
    };

    const stand = (target: THREE.Vector3, distance: number) => {
      camera.position.set(
        target.x + distance * Math.cos(view.pitch) * Math.sin(view.turn),
        target.y - distance * Math.cos(view.pitch) * Math.cos(view.turn),
        target.z + distance * Math.sin(view.pitch),
      );
      camera.lookAt(target);
      camera.updateMatrixWorld();
    };

    // where the camera has to be for every point to fit, at whatever angle it is turned
    const fit = (points: [number, number, number][]) => {
      let distance = 30;
      const target = new THREE.Vector3(0, 0, 0.6);
      for (let pass = 0; pass < 4; pass++) {
        stand(target, distance);
        let [left, right, bottom, top] = [Infinity, -Infinity, Infinity, -Infinity];
        for (const point of points) {
          spot.set(...point).project(camera);
          left = Math.min(left, spot.x);
          right = Math.max(right, spot.x);
          bottom = Math.min(bottom, spot.y);
          top = Math.max(top, spot.y);
        }
        const half = Math.tan((camera.fov * Math.PI) / 360) * distance;
        const across = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
        const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
        target.addScaledVector(across, ((left + right) / 2) * half * camera.aspect);
        target.addScaledVector(up, ((bottom + top) / 2) * half);
        distance *= Math.max((right - left) / 2, (top - bottom) / 2) / 0.96;
      }
      return { target, distance };
    };

    const reach = (list: typeof blocks) =>
      list.flatMap((b) => [
        ...b.corners.map(([x, y]): [number, number, number] => [x, y, 0]),
        [b.at.x, b.at.y, b.height * (1 - 0.4 * view.zoom) + 0.45] as [number, number, number],
      ]);

    const frameAll = () => {
      const metro = fit(reach(blocks));
      if (view.zoom < 0.001) return stand(metro.target, metro.distance);
      const centre = fit([
        ...reach(blocks.filter((b) => CORE.includes(b.code))),
        ...campusRings[0].map(([x, y]): [number, number, number] => [x, y, 0]),
      ]);
      stand(metro.target.lerp(centre.target, view.zoom), metro.distance + (centre.distance - metro.distance) * view.zoom);
    };

    const placeTags = () => {
      const taken: DOMRect[] = [];
      // a crowded label moves up out of the way before it gives up
      const put = (element: HTMLElement, [x, y]: readonly [number, number], forced: boolean) => {
        const w = element.offsetWidth;
        const h = element.offsetHeight;
        const free = [0, 1, 2]
          .map((lift) => new DOMRect(x - w / 2, y - h - lift * (h + 2), w, h))
          .find((r) => !taken.some((t) => r.left < t.right && r.right > t.left && r.top < t.bottom && r.bottom > t.top));
        const rect = free ?? new DOMRect(x - w / 2, y - h, w, h);
        const offMap = x < 0 || x > box.clientWidth || y < 0 || y > box.clientHeight;
        element.style.visibility = !offMap && (free || forced) ? 'visible' : 'hidden';
        element.style.transform = `translate(${Math.round(rect.x)}px, ${Math.round(rect.y)}px)`;
        if (free || forced) taken.push(rect);
      };
      const rank = (code: string) => (code === over ? 2e6 : code === picked ? 1e6 : values[code]?.rent ?? 0);
      const { values, picked } = latest.current;
      // like the ZIP labels: the price alone until the campus is chosen or pointed at
      const { campusRent } = latest.current;
      const named = picked === 'campus' || over === 'campus';
      campusTag.element.textContent = campusRent === null ? 'UW campus' : named ? `UW campus ${money(campusRent)}` : money(campusRent);
      put(campusTag.element, toScreen(campusTag.at.x, campusTag.at.y, SLAB + campus.position.z + 0.06), true);
      // lake names go next, so the water stays identifiable
      for (const lake of lakeTags) put(lake.element, toScreen(lake.at.x, lake.at.y, 0.02), false);
      for (const b of [...blocks].sort((a, z) => rank(z.code) - rank(a.code))) {
        const value = values[b.code];
        const full = b.code === picked || b.code === over;
        b.element.className = full ? 'relief-tag full' : 'relief-tag';
        b.element.textContent = !value ? '' : full ? `${names[b.code]} ${money(value.rent)}` : money(value.rent);
        if (!value) b.element.style.visibility = 'hidden';
        else put(b.element, toScreen(b.at.x, b.at.y, b.pillar.position.z + b.pillar.scale.z + 0.1), full);
      }
    };

    const step = (now: number) => {
      frame = 0;
      started ||= now;
      const delta = Math.min(50, now - (previous || now - 16));
      previous = now;
      const ease = still ? 1 : 1 - Math.exp(-delta / 130);
      let moving = false;
      const near = (from: number, to: number) => {
        const next = from + (to - from) * ease;
        if (Math.abs(to - next) < 0.002) return to;
        moving = true;
        return next;
      };
      const { values, picked, ceiling } = latest.current;
      view.turn = near(view.turn, aim.turn);
      view.pitch = near(view.pitch, aim.pitch);
      view.zoom = near(view.zoom, latest.current.focus ? 1 : 0);
      blocks.forEach((b, i) => {
        const value = values[b.code];
        // pillars rise one after another the first time the map is seen
        const due = still || now - started > i * 45;
        b.height = value ? (value.rent / ceiling) * TALLEST : 0;
        // seen up close the pillars slim down and shorten together, so the ground stays readable
        const slim = 1 - 0.55 * view.zoom;
        b.pillar.scale.x = b.pillar.scale.y = slim;
        b.pillar.scale.z = near(b.pillar.scale.z, due ? Math.max(0.001, b.height * (1 - 0.4 * view.zoom)) : 0.001);
        b.pillar.visible = Boolean(value);
        if (!due) moving = true;
        b.mesh.position.z = near(b.mesh.position.z, b.code === picked ? 0.16 : b.code === over ? 0.08 : 0);
        b.pillar.position.z = SLAB + b.mesh.position.z;
        b.pillar.geometry = b.code === picked ? ink : amber;
        const goal = tint(value?.change);
        b.color.lerp(goal, ease);
        if (Math.abs(b.color.r - goal.r) + Math.abs(b.color.g - goal.g) + Math.abs(b.color.b - goal.b) > 0.01) moving = true;
        b.top.color.copy(b.color);
        b.side.color.copy(b.color).multiplyScalar(0.7);
        (b.rim.material as THREE.LineBasicMaterial).color.set(token(b.code === picked ? 'ink' : 'card'));
      });
      const chosen = picked === 'campus' ? 0.16 : over === 'campus' ? 0.08 : 0;
      campus.position.z = near(campus.position.z, Math.max(chosen, ...under.map((b) => b.mesh.position.z)));
      (campus.material as THREE.MeshLambertMaterial).color.set(token(picked === 'campus' ? 'ink' : 'shade-deep'));
      frameAll();
      renderer.render(scene, camera);
      placeTags();
      if (moving && visible) frame = requestAnimationFrame(step);
    };
    const wake = () => {
      if (!frame && visible) {
        previous = 0;
        frame = requestAnimationFrame(step);
      }
    };
    redraw.current = wake;

    const size = new ResizeObserver(() => {
      const w = box.clientWidth;
      const h = box.clientHeight;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      wake();
    });
    size.observe(box);
    const sight = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        wake();
      },
      { threshold: 0.15 },
    );
    sight.observe(box);

    const ray = new THREE.Raycaster();
    const hit = (event: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(
        new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((event.clientY - rect.top) / rect.height) * 2),
        camera,
      );
      return (ray.intersectObjects([campus, ...blocks.flatMap((b) => [b.mesh, b.pillar])], false)[0]?.object.userData.code as string | undefined) ?? '';
    };
    let drag: { x: number; y: number; turn: number; pitch: number; moved: boolean } | null = null;
    const canvas = renderer.domElement;
    canvas.onpointerdown = (event) => {
      drag = { x: event.clientX, y: event.clientY, turn: aim.turn, pitch: aim.pitch, moved: false };
      canvas.setPointerCapture(event.pointerId);
    };
    canvas.onpointermove = (event) => {
      if (drag) {
        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;
        drag.moved ||= Math.abs(dx) + Math.abs(dy) > 5;
        aim.turn = drag.turn - dx * 0.006;
        aim.pitch = Math.max(0.45, Math.min(1.15, drag.pitch + dy * 0.004));
      } else {
        over = hit(event);
        canvas.style.cursor = over ? 'pointer' : 'grab';
      }
      wake();
    };
    canvas.onpointerup = (event) => {
      const code = drag && !drag.moved ? hit(event) : '';
      drag = null;
      if (code) choose(code);
    };
    canvas.onpointercancel = () => (drag = null);
    canvas.onpointerleave = () => {
      over = '';
      wake();
    };
    canvas.ondblclick = () => {
      Object.assign(aim, HOME);
      wake();
    };
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Model of Madison. A pillar on each ZIP code stands as tall as its typical rent.');

    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      sight.disconnect();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
          object.geometry.dispose();
          [object.material].flat().forEach((m) => m.dispose());
        }
      });
      amber.dispose();
      ink.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      box.replaceChildren();
    };
  }, [props.geo]);

  useEffect(() => redraw.current());

  return <div ref={host} className="relief" />;
}
