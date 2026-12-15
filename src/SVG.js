class SVG {
	static scenesToSVG(sceneOrScenes, width, height) {
		const scenes = Array.isArray(sceneOrScenes) ? sceneOrScenes : [sceneOrScenes];
		const sceneSVG = scenes.map((scene, index) => {
			scene.drawHiddenLine({ render: false });
			return scene.toSVG(index);
		}).join('');
		return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">\n` +
			'<rect width="100%" height="100%" fill="white"/>\n' +
			sceneSVG +
			'</svg>\n';
	}

	static downloadSVGFile(svgContent, fileName) {
		if (!fileName) {
			const now = new Date();
			const hours = String(now.getHours()).padStart(2, '0');
			const minutes = String(now.getMinutes()).padStart(2, '0');
			fileName = `plotter_export_${hours}${minutes}.svg`;
		}

		const blob = new Blob([svgContent], { type: 'image/svg+xml' });
		const url = URL.createObjectURL(blob);
		const link = document.createElement('a');
		link.download = fileName;
		link.href = url;
		document.body.appendChild(link);
		link.click();
		document.body.removeChild(link);
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}
}

export default SVG;
