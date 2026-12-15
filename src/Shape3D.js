class Shape3D {
	// constructor n-edges
	// ngons = [ [v1, v2, v3, v4], [v5, v6, v7, v8], ... ]
	constructor(ngons, clr) {
		// Tiefe Kopie, um Referenzfehler zu vermeiden
		this.ngons = ngons.map(ngon => ngon.map(pt => pt.copy()));
		this.clr = clr;

		// Physik & Rotation (unverändert)
		this.vel = createVector(0, 0, 0);
		this.acc = createVector(0, 0, 0);
		this.applyGravity = createVector(0, 0, 0);
		this.rot = createVector(0, 0, 0);
		this.rotVel = createVector(0, 0, 0);

		this.genBbox();
	}

	drawPlotterData() {
		// console.log(this.lastPlotterData); noLoop();
		push();
		noFill()
		
		stroke(128);
		strokeWeight(1);
		drawingContext.setLineDash([2, 3]);
		this.drawFaces(this.lastPlotterData.back);
		drawingContext.setLineDash([]);
		
		stroke(32);
		strokeWeight(2);
		this.drawFaces(this.lastPlotterData.front);
		
		pop();
	}
	drawFaces(faces) {
		for (const face of faces) {
			beginShape();
			for (const v of face) vertex(v.x, v.y);
			endShape();
		}
	}
	pointsToSVGPath(points) {
		if (points.length < 2) return '';
		return `M ${points.map(point => `${point.x} ${point.y}`).join(' L ')}`;
	}

	toSVG(shapeIndex = 0) {
		let svg = ` <g id="shape-${shapeIndex}" fill="none" stroke="black">\n`;

		if (this.lastPlotterData) {
			const appendPaths = (paths, attributes) => {
				svg += `  <g ${attributes}>\n`;
				for (const path of paths) {
					const d = this.pointsToSVGPath(path);
					svg += `   <path d="${d}" />\n`;
				}
				svg += '  </g>\n';
			};

			appendPaths(this.lastPlotterData.front, 'id="fg-lines" fill="none" stroke="black" stroke-width="1.2"');
			appendPaths(this.lastPlotterData.back, 'id="bg-lines" fill="none" stroke="black" stroke-width="0.5" stroke-dasharray="2,2" opacity="0.4"');
		}

		svg += ' </g>\n';
		return svg;
	}
	drawPrj(off, { pos, fov = 45, zoom = 2 }, viewportSize) {
		push();
		// translate(off.x, off.y)

		this.lastPlotterData = {
			front: [], back: []
		};

		this.enforceOutwardFaceOrder();
		for (let ngon of this.ngons) {
			// 1. Umwandeln in 2D Screen-Koordinaten
			const pts2D = this.camPrj(pos, ngon, fov, zoom, viewportSize).map((p) => p5.Vector.add(p, off));
			// console.log("Shape3D.drawPrj()", ngon, pts2D); noLoop();
			// let pts2D = ngon.map(pt => getScreenCoords(pt));

			// 2. Shoelace-Algorithmus (Flächeninhalt im 2D Raum)
			let area2D = 0;
			for (let i = 0; i < pts2D.length; i++) {
				let j = (i + 1) % pts2D.length;
				area2D += (pts2D[i].x * pts2D[j].y) - (pts2D[j].x * pts2D[i].y);
			}
			let fullPath = [...pts2D, pts2D[0].copy()];

			if (area2D > 0) {
				this.lastPlotterData.front.push(fullPath);
			} else {
				this.lastPlotterData.back.push(fullPath);
			}
		}

		this.drawPlotterData()

		pop();
	}
	drawPolys(polys) {
		// console.log("drawPolys()", polys);
		for (const poly of polys) {
			beginShape();
			for (const p of poly) vertex(p.x, p.y)
			endShape();
		}
	}
	camPrj(cam, pts, fov = 45, zoom = 1.0, viewportSize) {
    if (!Number.isFinite(viewportSize) || viewportSize <= 0) {
        throw new RangeError('viewportSize must be a positive finite number.');
    }

    const prj = [];
    
    const d = (viewportSize / 2) / Math.tan(radians(fov) / 2) * zoom;

    for (let p of pts) {
        // The distance from the camera to the point
        const relativeZ = p.z - cam.z;

        // Important: If relativeZ is 0 or negative, the point is 
        // behind the camera lens and cannot be projected.
        if (relativeZ <= 0.1) continue; 

        // Project X and Y
        // We subtract cam.x/y to get the position relative to the camera
        let x = ((p.x - cam.x) * d) / relativeZ;
        let y = ((p.y - cam.y) * d) / relativeZ;

        // Offset the result so (0,0) is in the center of your plotter area
        // x += width / 2;
        // y += height / 2;

        prj.push(createVector(x, y, p.z));
    }
    return prj;
}

	setGravity(g) {
		this.applyGravity = g.copy();
	}

	update() {
		if (!this.ngons || this.ngons.length === 0) return;

		// 1. Rotation berechnen (muss VOR der Translation passieren)
		if (this.rotVel.mag() > 0.0001) { // Nur wenn nötig
			this.applyRotation(this.rotVel);
		}

		// apply physics
		this.acc.add(this.applyGravity);
		this.vel.add(this.acc);
		this.translate(this.vel);

		// 3. WICHTIG: Die Bounding Box muss nach jeder Rotation/Translation neu berechnet werden!
		this.genBbox();

		// Dämpfung 
		this.rotVel.mult(0.98);
		this.vel.mult(0.99);
		this.acc.mult(0);

		this.enforceOutwardFaceOrder();
	}

	applyRotation(rVel) {
		// Wir müssen um den Mittelpunkt des Objekts rotieren!
		let c = this.bbox.center;

		for (const ngon of this.ngons) {
			for (const pt of ngon) {
				// 1. Punkt zum Ursprung (0,0,0) verschieben (relativ zum Center)
				pt.sub(c);

				// 2. Nacheinander um alle Achsen rotieren
				if (rVel.x !== 0) {
					// this.rotateAxis(pt, rVel.x, 'x');
					let y = pt.y, z = pt.z;
					pt.y = y * cos(rVel.x) - z * sin(rVel.x);
					pt.z = y * sin(rVel.x) + z * cos(rVel.x);
				}
				if (rVel.y !== 0) {
					// this.rotateAxis(pt, rVel.y, 'y');
					let x = pt.x, z = pt.z;
					pt.x = x * cos(rVel.y) + z * sin(rVel.y);
					pt.z = -x * sin(rVel.y) + z * cos(rVel.y);
				}
				if (rVel.z !== 0) {
					// this.rotateAxis(pt, rVel.z, 'z');
					let x = pt.x, y = pt.y;
					pt.x = x * cos(rVel.z) - y * sin(rVel.z);
					pt.y = x * sin(rVel.z) + y * cos(rVel.z);
				}

				// 3. Punkt zurück verschieben
				pt.add(c);
			}
		}
	}
	rotateAxis_(v, angle, axis) {
		if (axis === 'x') {
			let y = v.y, z = v.z;
			v.y = y * cos(angle) - z * sin(angle);
			v.z = y * sin(angle) + z * cos(angle);
		} else if (axis === 'y') {
			let x = v.x, z = v.z;
			v.x = x * cos(angle) + z * sin(angle);
			v.z = -x * sin(angle) + z * cos(angle);
		} else if (axis === 'z') {
			let x = v.x, y = v.y;
			v.x = x * cos(angle) - y * sin(angle);
			v.y = x * sin(angle) + y * cos(angle);
		}
	}

	translate(d) {
		for (const ngon of this.ngons) {
			for (const pt of ngon) pt.add(d);
		}
		if (this.bbox) {
			this.bbox.min.add(d);
			this.bbox.max.add(d);
			this.bbox.center.add(d);
		}
	}

	explode(originVec, force = 5.0) {
		if (!this.ngons || this.ngons.length === 0) return;
		let dir = p5.Vector.sub(this.bbox.center, originVec);
		dir.normalize();
		this.vel.add(p5.Vector.mult(dir, force));
		this.rotVel = createVector(random(-0.1, 0.1) * force, random(-0.1, 0.1) * force, random(-0.1, 0.1) * force);
	}

	enforceOutwardFaceOrder(dbg = false) {
		let center = this.bbox.center;

		for (let ngon of this.ngons) {
			if (ngon.length < 3) continue;

			// 1. Berechne die Normale der Fläche
			let v1 = p5.Vector.sub(ngon[1], ngon[0]);
			let v2 = p5.Vector.sub(ngon[2], ngon[0]);
			let n = v1.cross(v2);

			// 2. Vektor vom Schwerpunkt des Objekts zu einem Punkt der Fläche
			let toFace = p5.Vector.sub(ngon[0], center);

			// 3. Wenn die Normale nach INNEN zeigt (Winkel > 90° zum Zentrumsvektor),
			// drehen wir die Punktreihenfolge um.
			if (n.dot(toFace) < 0) {
				ngon.reverse();
				if (dbg) console.log("enforceOutwardFaceOrder(): reversed")
			}
		}
	}

	genBbox() {
		if (!this.ngons || this.ngons.length === 0) return;

		const INFITY = 999999999;
		let minVec = createVector(INFITY, INFITY, INFITY);
		let maxVec = createVector(-INFITY, -INFITY, -INFITY);
		for (const ngon of this.ngons) {
			for (const pt of ngon) {
				if (pt.x < minVec.x) minVec.x = pt.x;
				if (pt.y < minVec.y) minVec.y = pt.y;
				if (pt.z < minVec.z) minVec.z = pt.z;
				if (pt.x > maxVec.x) maxVec.x = pt.x;
				if (pt.y > maxVec.y) maxVec.y = pt.y;
				if (pt.z > maxVec.z) maxVec.z = pt.z;
			}
		}
		this.bbox = {
			min: minVec,
			max: maxVec,
			center: createVector((minVec.x + maxVec.x) * 0.5, (minVec.y + maxVec.y) * 0.5, (minVec.z + maxVec.z) * 0.5),
			dim: createVector(maxVec.x - minVec.x, maxVec.y - minVec.y, maxVec.z - minVec.z)
		};
	}

}

export default Shape3D;