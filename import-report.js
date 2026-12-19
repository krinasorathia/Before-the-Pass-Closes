async function recognizeReport(file) {
  if (!file || file.size > 15000000)
    throw Error("Choose a PNG, JPEG or PDF up to 15 MB.");
  const { default: ocr } = await import("/vendor/ocr/tesseract.esm.min.js");
  const base = location.origin + "/vendor/ocr";
  const worker = await ocr.createWorker("eng", 1, {
    workerPath: base + "/worker.min.js",
    corePath: base + "/tesseract-core-lstm.wasm.js",
    langPath: base,
    workerBlobURL: false,
  });
  try {
    await worker.setParameters({ tessedit_pageseg_mode: "6" });
    const read = async (image) => (await worker.recognize(image)).data.text;
    if (file.type !== "application/pdf") return await read(file);
    const pdf = await import("/vendor/ocr/pdf.min.mjs");
    pdf.GlobalWorkerOptions.workerSrc = base + "/pdf.worker.min.mjs";
    const doc = await pdf.getDocument({
      data: new Uint8Array(await file.arrayBuffer()),
      isEvalSupported: false,
    }).promise;
    try {
      if (doc.numPages > 5) throw Error("Choose up to five pages per report.");
      let result = "";
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const size = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({
          scale: 2100 / Math.max(size.width, size.height),
        });
        const canvas = document.createElement("canvas");
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvasContext: canvas.getContext("2d"), viewport })
          .promise;
        result += "\n" + (await read(canvas));
      }
      return result;
    } finally {
      await doc.destroy();
    }
  } finally {
    await worker.terminate();
  }
}
function reportImporter(form, catalog, villageName) {
  const section = document.createElement("details");
  section.className = "scan";
  section.innerHTML =
    '<summary>Import village report</summary><p>Choose a printed English PDF, PNG or JPEG. Use one supply per line with its name, stock and requirement. Review highlighted values before saving.</p><input type="file" accept="application/pdf,image/png,image/jpeg"><button type="button">Read document</button><output></output><details hidden><summary>Recognized text</summary><pre></pre></details>';
  form.before(section);
  const button = section.querySelector("button"),
    status = section.querySelector("output");
  button.onclick = async () => {
    button.disabled = true;
    status.textContent = "Reading on this device…";
    try {
      const text = await recognizeReport(
        section.querySelector("input").files[0],
      );
      if (!form.isConnected) return;
      section.querySelector("details").hidden = false;
      section.querySelector("pre").textContent = text;
      const matches = new Map();
      const normalize = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
      const place = text.match(/^village\s*[:\-]\s*(.+)$/im)?.[1];
      if (place && normalize(place) !== normalize(villageName))
        throw Error(
          "The report names " + place + ". Select the matching village first.",
        );
      for (const line of text.split(/\r?\n/)) {
        const numbers = line.match(/\d+/g);
        if (numbers?.length !== 2 || /[-−]\s*\d/.test(line)) continue;
        const [stock, need] = numbers.map(Number);
        const item = catalog.find(
          (p) => normalize(line.split(/\d/)[0]) === normalize(p.name),
        );
        if (!item || !need || need > 1000000 || stock > 1000000) continue;
        matches.set(item.id, matches.has(item.id) ? null : [stock, need]);
      }
      let count = 0,
        locked = 0;
      for (const [id, values] of matches) {
        if (!values) continue;
        if (!form.querySelector('[aria-label="Stock ' + id + '"]')) {
          form.querySelector("#extra-item").value = id;
          form.querySelector("#add-line").click();
        }
        const fields = ["Stock", "Requirement"].map((key) =>
          form.querySelector('[aria-label="' + key + " " + id + '"]'),
        );
        const remove = fields[0].closest("tr").querySelector("[type=checkbox]");
        if (remove?.checked) continue;
        fields.forEach((field, i) => {
          if (field.disabled) {
            locked++;
            return;
          }
          field.value = values[i];
          field.style.background = "#fff1bf";
        });
        count++;
      }
      status.textContent =
        count +
        " supplies filled. " +
        locked +
        " locked stock fields preserved. Check all quantities against the original. Unmatched rows stay unchanged.";
    } catch (err) {
      status.textContent = err.message;
    } finally {
      button.disabled = false;
    }
  };
}
