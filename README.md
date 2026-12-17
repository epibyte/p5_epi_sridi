# p5-epi-sridi

`p5-epi-sridi` adds lightweight 3D shape and scene helpers to p5.js sketches,
with an emphasis on clean vector-style drawing and SVG export for plotting.
Create a shape from polygon faces, place it in a scene, draw or animate it, and
export one or more scenes as SVG.

## Use in OpenProcessing

The distribution is an IIFE build that exposes the `EpiSriDiPckg` global. Add
the distribution URL as an external script/library in your OpenProcessing
sketch:

```text
https://cdn.jsdelivr.net/gh/epibyte/p5_epi_sridi@v0.0.17/dist/p5-epi-sridi.js
```

Use a release tag that contains the distribution file. The examples below use
p5.js global mode, as provided by OpenProcessing.

### Cut and animate a tetrahedron

This sketch creates a tetrahedron, cuts it with a plane, and animates the
resulting pieces. Press **S** to download an SVG.

```js
let scene;

function setup() {
  createCanvas(windowWidth, windowHeight);
  frameRate(30);
  strokeJoin(ROUND);

  function getTetrahedronFaces(r = 90) {
    const vertices = [
      createVector(0, -r, 0),
      createVector(-r, r, r),
      createVector(r, r, r),
      createVector(0, r, -r)
    ];
    const faces = [
      [vertices[0], vertices[2], vertices[1]],
      [vertices[0], vertices[3], vertices[2]],
      [vertices[0], vertices[1], vertices[3]],
      [vertices[1], vertices[2], vertices[3]]
    ];
    return faces;
  }

  const sze = min(width, height) * 0.2;
  const shape = new EpiSriDiPckg.Shape3D(getTetrahedronFaces(sze), color("navy"));
  scene = new EpiSriDiPckg.Scene3D([shape], width, height, width / 2, height / 2);
  scene.cutShapesWithPlane();
  scene.explode(p5.Vector.random3D().mult(sze));
}

function draw() {
  background(250);
  scene.update();
  scene.draw();
}

function keyPressed() {
  if (key === 's' || key === 'S') {
    const svgCode = EpiSriDiPckg.SVG.scenesToSVG(scene, width, height);
    EpiSriDiPckg.SVG.downloadSVGFile(svgCode);
  }
}
```

Pass one scene or an array of scenes to `SVG.scenesToSVG`:

```js
const svgCode = EpiSriDiPckg.SVG.scenesToSVG([sceneA, sceneB], width, height);
EpiSriDiPckg.SVG.downloadSVGFile(svgCode, 'plot.svg');
```

## Classes

### `Scene3D`

Owns a collection of shapes, a viewport, and camera settings.

- `new Scene3D(shapes, width, height, centerX, centerY)` — create a scene.
- `setCam(camera)` — replace camera settings. The camera supports:
  - `pos` — camera position. Required by `setCam()`.
  - `target` — point the camera looks toward. Defaults to `(0, 0, 0)`.
  - `up` — camera up direction. Defaults to `(0, 1, 0)`.
  - `fov` — vertical field of view in degrees. Defaults to `45` when passed
    to `setCam()`.
  - `zoom` — projection zoom. Defaults to `1.2` when passed to `setCam()`.

  By default, a newly constructed scene uses
  `pos = (0, 0, -2000)`, `target = (0, 0, 0)`,
  `up = (0, 1, 0)`, `fov = 25`, and `zoom = 1.2`.

```js
scene.setCam({
  pos: createVector(500, 300, -1000),
  target: createVector(0, 0, 0),
  up: createVector(0, 1, 0),
  fov: 30,
  zoom: 1
});
```
- `update()` — update its shapes.
- `draw()` — call `drawHiddenLine()` to render visible edges solid and occluded
  edges dashed, and render visible separate-shape intersections as solid
  0.5-unit lines.
- `drawBasic()` — render projected face edges without hidden-line removal,
  classifying camera-facing and back-facing faces by winding.
- `drawHiddenLine()` — explicitly render hidden-line output.
- `explode(origin, force)` — apply an outward impulse to the shapes. The
  default force is `1.5`.
- `cutShapesWithPlane(size)` — split shapes with a randomly placed plane.
- `gravShapes()` — apply gravity based on the shapes' vertical positions.
- `toSVG(sceneIndex)` — return this scene's SVG group fragment.

### `Shape3D`

Represents a 3D object as an array of polygon faces. Each face is an array of
p5 vectors, listed cyclically around the face boundary.

For reliable front/back classification and plane cutting, provide a closed
mesh with consistent face winding: adjacent faces must traverse their shared
edge in opposite directions. `Shape3D` copies the input vertices and uses the
mesh's signed volume to correct the global winding by reversing all faces when
needed. It does not repair individual faces with inconsistent winding, nor
does it infer outward orientation for open or non-manifold meshes.

- `new Shape3D(faces, color)` — create a shape from polygon faces.
- `await Shape3D.fromOBJFile(filename, color)` — asynchronously load an OBJ file
  and return a shape. Uses p5.js `loadStrings()`; call it with `await` inside an
  `async` function.
- `Shape3D.fromOBJData(data, color)` — create a shape from OBJ text or an array
  of lines, such as data returned by `loadStrings()`.
- `update()` and `drawPrj(offset, camera, viewportSize)` — update and project
  the shape for the given viewport size.
- `setGravity(vector)` — set its gravity acceleration.
- `setDamping(rotation, velocity)` — set rotational and linear velocity
  damping coefficients in the range `0`–`1` (defaults: `0.98`, `0.99`).
- `scale(factor, center)` — uniformly scale the geometry around `center`, or
  around the bounding-box center when omitted. The factor must be positive.
- `translate(vector)` — move the shape by a p5 vector.
- `explode(origin, force)` — apply an impulse and rotation.
- `toSVG(shapeIndex)` — serialize its most recently drawn plotter paths.

The OBJ loader reads vertex (`v`) and face (`f`) records, including polygon
faces, slash-separated vertex references, and negative vertex indices. Other
records, including texture coordinates, normals, groups, and materials, are
ignored. The supplied color is used for the entire shape; OBJ/MTL colors are
not applied.

OBJ factories return a `Shape3D`, not a scene. Add the result to a scene as
usual. Since `fromOBJFile()` is asynchronous, wait for it before creating or
drawing the scene. In p5.js, pause drawing while the model loads:

```js
let scene;

function setup() {
  createCanvas(windowWidth, windowHeight);
  noLoop();
  loadObjScene();
}

async function loadObjScene() {
  const shape = await EpiSriDiPckg.Shape3D.fromOBJFile(
    'models/model.obj',
    color('navy')
  );
  scene = new EpiSriDiPckg.Scene3D([shape], width, height);
  loop();
}

function draw() {
  if (!scene) return;
  background(250);
  scene.update();
  scene.draw();
}
```

SVG groups use the shape's p5 color converted to a `#rrggbb` stroke value.
Visible surface intersections are exported in their own solid, 1-unit stroke
group.

### `Plane3D`

Represents a plane using a point and a normal vector. It is also used internally
by `Scene3D.cutShapesWithPlane()`.

- `new Plane3D(point, normal)`
- `distanceTo(point)`
- `lineIntersection(start, end)`
- `clipPolygon(polygon)`
- `uniquePoints(points, tolerance)`
- `sortPoints(points)`

### `SVG`

Static utilities for collecting and downloading SVG output.

- `SVG.scenesToSVG(sceneOrScenes, width, height)` — compute hidden-line output
  and return a complete SVG document from one scene or an array of scenes.
- `SVG.downloadSVGFile(svgCode, fileName)` — download SVG text in the browser.

The library uses p5.js global-mode functions and vectors; load p5.js before the
distribution. For source/build instructions, see [rollup.config.mjs](./rollup.config.mjs).
