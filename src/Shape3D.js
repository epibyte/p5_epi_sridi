class Shape3D {
	// constructor n-edges
	// ngons = [ [v1, v2, v3, v4], [v5, v6, v7, v8], ... ]
	constructor(ngons, clr) {
		// deep copy, to avoid modifying the original points outside this class
		this.ngons = ngons.map(ngon => ngon.map(pt => pt.copy()));
		this.clr = clr;

		// physics & rotation
		this.vel = createVector(0, 0, 0);
		this.acc = createVector(0, 0, 0);
		this.applyGravity = createVector(0, 0, 0);
		this.rotVel = createVector(0, 0, 0);
		this.setDamping(); // { rotation: 0.98, velocity: 0.99 }

		this.genBbox();
		this.orientOutward();
	}

	static async fromOBJFile(filename, color) {
		const data = await loadStrings(filename);
		return Shape3D.fromOBJData(data, color);
	}

	static fromOBJData(data, color) {
		if (typeof data !== 'string' && !Array.isArray(data)) {
			throw new TypeError('OBJ data must be a string or an array of lines.');
		}

		const lines = typeof data === 'string' ? data.split(/\r?\n/) : data;
		const vertices = [];
		const faces = [];

		for (let lineNumber = 0; lineNumber < lines.length; lineNumber++) {
			if (typeof lines[lineNumber] !== 'string') {
				throw new TypeError(`OBJ line ${lineNumber + 1} must be a string.`);
			}

			const parts = lines[lineNumber].split('#', 1)[0].trim().split(/\s+/);
			if (!parts[0]) continue;

			if (parts[0] === 'v') {
				const coordinates = parts.slice(1, 4).map(Number);
				if (coordinates.length !== 3 || coordinates.some(value => !Number.isFinite(value))) {
					throw new SyntaxError(`Invalid vertex on OBJ line ${lineNumber + 1}.`);
				}
				vertices.push(createVector(...coordinates));
			} else if (parts[0] === 'f') {
				if (parts.length < 4) {
					throw new SyntaxError(`Face on OBJ line ${lineNumber + 1} must have at least three vertices.`);
				}

				const face = parts.slice(1).map(vertexReference => {
					const indexText = vertexReference.split('/')[0];
					const objIndex = Number(indexText);
					if (!Number.isInteger(objIndex) || objIndex === 0) {
						throw new SyntaxError(`Invalid vertex index on OBJ line ${lineNumber + 1}.`);
					}

					const vertexIndex = objIndex > 0 ? objIndex - 1 : vertices.length + objIndex;
					if (vertexIndex < 0 || vertexIndex >= vertices.length) {
						throw new RangeError(`Vertex index out of range on OBJ line ${lineNumber + 1}.`);
					}
					return vertices[vertexIndex];
				});
				faces.push(face);
			}
		}

		return new Shape3D(faces, color);
	}

	drawPlotterData() {
		push();
		noFill();
		
		stroke(this.clr);
		strokeWeight(0.5);
		drawingContext.setLineDash([2, 3]);
		this.drawFaces(this.lastPlotterData.back);
		drawingContext.setLineDash([]);
		
		strokeWeight(0.5);
		this.drawFaces(this.lastPlotterData.intersections || []);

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

	toSVGHexColor() {
		const channels = [red(this.clr), green(this.clr), blue(this.clr)];
		if (channels.some(channel => !Number.isFinite(channel))) {
			throw new TypeError('Shape color must be a valid p5 color to export SVG.');
		}

		const hex = channels.map(channel =>
			Math.max(0, Math.min(255, Math.round(channel))).toString(16).padStart(2, '0')
		);
		return `#${hex.join('')}`;
	}

	toSVG(shapeIndex = 0) {
		let svg = ` <g id="shape-${shapeIndex}" fill="none" stroke="${this.toSVGHexColor()}">\n`;

		if (this.lastPlotterData) {
			const appendPaths = (paths, attributes) => {
				svg += `  <g ${attributes}>\n`;
				for (const path of paths) {
					const d = this.pointsToSVGPath(path);
					svg += `   <path d="${d}" />\n`;
				}
				svg += '  </g>\n';
			};

			appendPaths(this.lastPlotterData.front, 'id="fg-lines" fill="none" stroke-width="1.2"');
			appendPaths(this.lastPlotterData.back, 'id="bg-lines" fill="none" stroke-width="0.5" stroke-dasharray="2,2" opacity="0.4"');
			appendPaths(this.lastPlotterData.intersections || [], 'id="intersection-lines" fill="none" stroke-width="1"');
		}

		svg += ' </g>\n';
		return svg;
	}
	drawPrj(off, camera, viewportSize) {
		push();

		this.lastPlotterData = {
			front: [], back: [], intersections: []
		};

		const fov = camera.fov === undefined ? 45 : camera.fov;
		const zoom = camera.zoom === undefined ? 2 : camera.zoom;

		for (let ngon of this.ngons) {
			// calculate projected 2D points
			const pts2D = this.camPrj(camera, ngon, fov, zoom, viewportSize).map((p) => p5.Vector.add(p, off));

			// Shoelace-Algorithmus (area in 2D space)
			let area2D = 0;
			let minX = Infinity, maxX = -Infinity;
			let minY = Infinity, maxY = -Infinity;
			for (let i = 0; i < pts2D.length; i++) {
				let j = (i + 1) % pts2D.length;
				area2D += (pts2D[i].x * pts2D[j].y) - (pts2D[j].x * pts2D[i].y);
				minX = Math.min(minX, pts2D[i].x);
				maxX = Math.max(maxX, pts2D[i].x);
				minY = Math.min(minY, pts2D[i].y);
				maxY = Math.max(maxY, pts2D[i].y);
			}
			const projectedExtent = Math.max(maxX - minX, maxY - minY);
			const edgeOnTolerance = Math.max(1, projectedExtent);
			let fullPath = [...pts2D, pts2D[0].copy()];

			if (area2D <= edgeOnTolerance) {
				this.lastPlotterData.front.push(fullPath);
			} else {
				this.lastPlotterData.back.push(fullPath);
			}
		}

		this.drawPlotterData()

		pop();
	}
	camPrj(cam, pts, fov = 45, zoom = 1.0, viewportSize) {
    if (!Number.isFinite(viewportSize) || viewportSize <= 0) {
        throw new RangeError('viewportSize must be a positive finite number.');
    }

    const prj = [];
    const pos = cam.pos || cam;
    const target = cam.target || createVector(0, 0, 0);
    const up = cam.up || createVector(0, 1, 0);
    const forward = p5.Vector.sub(target, pos);
    if (forward.magSq() < 1e-12) forward.set(0, 0, 1);
    forward.normalize();

    let right = p5.Vector.cross(up, forward);
    if (right.magSq() < 1e-12) right = createVector(1, 0, 0);
    right.normalize();
    const cameraUp = p5.Vector.cross(forward, right).normalize();

    const d = (viewportSize / 2) / Math.tan(radians(fov) / 2) * zoom;

    for (let p of pts) {
        const relative = p5.Vector.sub(p, pos);
        const depth = relative.dot(forward);
        if (depth <= 0.1) continue;

        const x = relative.dot(right) * d / depth;
        const y = relative.dot(cameraUp) * d / depth;
        prj.push(createVector(x, y, depth));
    }
    return prj;
}

	setGravity(g) {
		this.applyGravity = g.copy();
	}

	setDamping(rot = 0.98, vel = 0.99) {
		if (!Number.isFinite(rot) || rot < 0 || rot > 1) {
			throw new RangeError('Rotation damping must be between 0 and 1.');
		}
		if (!Number.isFinite(vel) || vel < 0 || vel > 1) {
			throw new RangeError('Velocity damping must be between 0 and 1.');
		}

		this.damping = { rotation: rot, velocity: vel };
	}

	update() {
		if (!this.ngons || this.ngons.length === 0) return;

		// apply rotation only if rotation velocity is significant
		if (this.rotVel.mag() > 0.0001) { // when negligible, skip rotation to avoid jitter
			this.applyRotation(this.rotVel);
		}

		// apply physics
		this.acc.add(this.applyGravity);
		this.vel.add(this.acc);
		this.translate(this.vel);

		// calculate bounding box after translation and rotation
		this.genBbox();

		// dampen rotation and velocity to simulate friction and air resistance
		this.rotVel.mult(this.damping.rotation);
		this.vel.mult(this.damping.velocity);
		this.acc.mult(0);

	}

	applyRotation(rVel) {
		// rotate thru center of bounding box
		let c = this.bbox.center;

		for (const ngon of this.ngons) {
			for (const pt of ngon) {
				// all pts are rotated around the center of the bounding box
				pt.sub(c);

				// rotate axis
				if (rVel.x !== 0) {
					let y = pt.y, z = pt.z;
					pt.y = y * cos(rVel.x) - z * sin(rVel.x);
					pt.z = y * sin(rVel.x) + z * cos(rVel.x);
				}
				if (rVel.y !== 0) {
					let x = pt.x, z = pt.z;
					pt.x = x * cos(rVel.y) + z * sin(rVel.y);
					pt.z = -x * sin(rVel.y) + z * cos(rVel.y);
				}
				if (rVel.z !== 0) {
					let x = pt.x, y = pt.y;
					pt.x = x * cos(rVel.z) - y * sin(rVel.z);
					pt.y = x * sin(rVel.z) + y * cos(rVel.z);
				}

				// move back to original position
				pt.add(c);
			}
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

	scale(f, center = null) {
		if (!Number.isFinite(f) || f <= 0) {
			throw new RangeError('Scale factor must be a positive finite number.');
		}
		if (!this.bbox) {
			throw new RangeError('Cannot scale a shape without geometry.');
		}

		const pivot = center === null
			? this.bbox.center.copy()
			: Number.isFinite(center.x) && Number.isFinite(center.y) && Number.isFinite(center.z)
				? createVector(center.x, center.y, center.z)
				: null;
		if (!pivot) {
			throw new TypeError('Scale center must be null or have finite x, y, and z coordinates.');
		}

		for (const ngon of this.ngons) {
			for (const pt of ngon) {
				pt.sub(pivot).mult(f).add(pivot);
			}
		}
		this.genBbox();
	}

	explode(originVec, force = 5.0) {
		if (!this.ngons || this.ngons.length === 0) return;
		let dir = p5.Vector.sub(this.bbox.center, originVec);
		dir.normalize();
		this.vel.add(p5.Vector.mult(dir, force));
		this.rotVel = createVector(random(-0.1, 0.1) * force, random(-0.1, 0.1) * force, random(-0.1, 0.1) * force);
	}

	orientOutward() {
		// Signed volume determines global winding for closed, consistently wound meshes.
		let signedVolume = 0;
		for (const ngon of this.ngons) {
			for (let i = 1; i < ngon.length - 1; i++) {
				const triangleNormal = p5.Vector.cross(ngon[i], ngon[i + 1]);
				signedVolume += p5.Vector.dot(ngon[0], triangleNormal);
			}
		}

		if (signedVolume < 0) {
			for (const ngon of this.ngons) ngon.reverse();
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