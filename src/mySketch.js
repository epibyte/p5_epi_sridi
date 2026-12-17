// EpiSriDiPckg https://github.com/epibyte/p5_epi_sridi
// https://cdn.jsdelivr.net/gh/epibyte/p5_epi_sridi@v0.0.17/dist/p5-epi-sridi.js

let scene;

async function setup() {
	createCanvas(windowWidth, windowHeight);
	frameRate(30);
	strokeJoin(ROUND);
	noLoop();

	function getTetradonFaces(r = 90) {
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
	const shape = new EpiSriDiPckg.Shape3D(getTetradonFaces(sze), color("navy"));
	const ship = await EpiSriDiPckg.Shape3D.fromOBJFile("VideoShip.obj", color(16));
	ship.scale(1.5*sze/max(ship.bbox.dim.x, ship.bbox.dim.y, ship.bbox.dim.z));
	// shape.explode(p5.Vector.random3D().mult(sze), 1.5)
	scene = new EpiSriDiPckg.Scene3D([shape, ship], width, height, width/2, height/2);
	scene.cutShapesWithPlane(); scene.cutShapesWithPlane();
	scene.explode(p5.Vector.random3D().mult(sze*0.3));

	loop();
}

function draw() {
	background(212);
	strokeWeight(1);
	for (let y = 9; y < height; y += 15) {
		for (let x = 7; x < width; x += 15) {
			point(x, y);
		}
	}

	scene.update();
	if (mouseIsPressed) {
		scene.drawBasic();
	} else {
		scene.draw();
	}
}

function keyPressed() {
	if (key === 's' || key === 'S') {
		const svgCode = EpiSriDiPckg.SVG.scenesToSVG(scene, width, height);
		EpiSriDiPckg.SVG.downloadSVGFile(svgCode);
	}
}