OPC.button('cutShapes', 'Cut Shapes');
OPC.button('explShapes', 'Eplode');
OPC.button('gravShapes', 'Gravity');
OPC.button('resetShapes', 'Reset');
OPC.button('exportShapes', 'Save');
const SZE = 333;
let scenes = []; // shapes = [];
let cam;
let triggerExport = false;

function setup() {
	createCanvas(windowWidth, windowHeight);
	describe("grid of 3d diamonds with different cuts in simple foreground and background strokes, easy to plot");
	// pixelDensity(1);

	noFill();
	stroke(244);
	strokeWeight(2);
	noStroke();
	strokeJoin(ROUND);
	strokeCap(ROUND);

	init();
}

function init(num = 2) {
	// shapes = [ new Sh3D(setupCube(SZE), getRandomColor()) ];
	const WW = SZE, HH = SZE; // SZE is cube size
	const NUMX = ~~(width/WW);
	const NUMY = ~~(height/HH);
	const OX = (width - NUMX*WW) / 2;
	const OY = (height - NUMY*HH) / 2;
	// console.log(NUMX, NUMY);

	// getCubeFaces, getMazarinCutFaces
	// const diamondShapeFunctions = [getDiamondFaces, getDiamondTableCutFaces, getDiamondOldSingleCutFaces];
	
	scenes = [];
	for (let j = 0, cy = OY + HH/2; j < NUMY; j++, cy += HH) {
		for (let i = 0, cx = OX + WW/2; i < NUMX; i++, cx += WW) {
			const diammondShapeF = random(diamondShapeFunctions);
			scenes.push(
				new EpiSriDiPckg.Scene3D( // getCubeFaces // getDiamondFaces
					[new EpiSriDiPckg.Shape3D(getupCube(SZE*1.1, createVector(0, 0, 0)), getRandomColor())],
					WW, HH, cx, cy
				)
			)
		}
	}
	explShapesF(p5.Vector.random3D()); // createVector(0, 0, 0)
}
function getupCube(sze = 100, tr = null) {
	let r = sze / 2; // Halbe Kantenlänge
	tr = tr || createVector(0, 0, 0); // createVector(0, 0, 500)

	// verticies
	let v = [
		createVector(-r, -r, -r), // 0: oben links hinten
		createVector(r, -r, -r), // 1: oben rechts hinten
		createVector(r, r, -r), // 2: unten rechts hinten
		createVector(-r, r, -r), // 3: unten links hinten
		createVector(-r, -r, r), // 4: oben links vorne
		createVector(r, -r, r), // 5: oben rechts vorne
		createVector(r, r, r), // 6: unten rechts vorne
		createVector(-r, r, r) // 7: unten links vorne
	];
	for (const p of v) p.add(tr)

	// faces
	return [
		// HINTEN (Gegen den Uhrzeigersinn von vorne betrachtet)
		[v[0], v[3], v[2], v[1]],
		// VORNE
		[v[4], v[5], v[6], v[7]],
		// OBEN
		[v[0], v[1], v[5], v[4]],
		// UNTEN
		[v[3], v[7], v[6], v[2]],
		// LINKS
		[v[0], v[4], v[7], v[3]],
		// RECHTS
		[v[1], v[2], v[6], v[5]]
	];
}

function draw() {
	background("beige"); // background("navy");

	// dotted bg
	stroke("grey");
	strokeWeight(2);
	for (let y = 9; y < height; y += 15) {
		for (let x = 7; x < width; x += 15) {
			point(x, y);
		}		
	}

	// draw scenes -> shapes
	push()
	for (const sc of scenes) {
		sc.update();
		sc.draw();
	}
	pop();

	// export svg, when trigger
	if (triggerExport) {
		const svgCode = EpiSriDiPckg.SVG.scenesToSVG(scenes, width, height);
		EpiSriDiPckg.SVG.downloadSVGFile(svgCode);
		triggerExport = false;
		console.log("SVG Export abgeschlossen.");
	}
	triggerExport = false;

}

function buttonPressed(variableName, value) {
	if (variableName === 'cutShapes') {
		cutShapesWithPlaneF();
	} else if (variableName === 'explShapes') {
		explShapesF(createVector(0, 0, 0));
	} else if (variableName === 'gravShapes') {
		gravShapesF()
	} else if (variableName === 'resetShapes') {
		init();
	} else if (variableName === 'exportShapes') {
		triggerExport = true;
	}
}

function cutShapesWithPlaneF() {
	// cutShapesWithPlane()
	for (const sc of scenes) {
		sc.cutShapesWithPlane();
	}
}

function explShapesF(origin) {
	for (const sc of scenes) {
		sc.explode(origin, 1.5);
	}
}

function gravShapesF(origin) {
	for (const sc of scenes) {
		sc.gravShapes();
	}
}

function getRandomColor() {
	return color(
		random(255),
		random(255),
		random(255)
	);
}

function getDevColor(clr, d = 8) {
	function devi(i, d = 16) {
		return constrain(i + random(-d, d), 0, 255);
	}
	const clr_r = devi(red(clr), d);
	const clr_g = devi(green(clr), d);
	const clr_b = devi(blue(clr), d);
	return color(clr_r, clr_g, clr_b);
}