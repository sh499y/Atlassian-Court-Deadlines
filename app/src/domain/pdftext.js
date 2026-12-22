// PDF → text, one string per page, with Mozilla's pdf.js (serverless build from `unpdf`).
//
// Kept free of Forge imports so the unit tests can run it on the sample letters.
// We import `unpdf/pdfjs` directly: the `unpdf` main entry probes for an optional
// `pdfjs-dist` with `import.meta.resolve`, which the Forge bundler cannot resolve.
//
// Scans without a text layer give pages with empty text (items = 0): the caller
// treats that as "needs manual entry" (OCR is out of scope).

import { getDocument } from 'unpdf/pdfjs';

/**
 * @param {Uint8Array} bytes  (pdf.js takes over / detaches the buffer)
 * @returns {Promise<{ pages: string[], items: number }>}
 */
export async function pdfPages(bytes) {
  // isEvalSupported: false keeps pdf.js from generating code at runtime;
  // useSystemFonts: false because a Forge function has no system fonts;
  // verbosity: 0 hides font warnings that do not affect text extraction.
  const loadingTask = getDocument({
    data: bytes,
    isEvalSupported: false,
    useSystemFonts: false,
    verbosity: 0,
  });
  try {
    const pdf = await loadingTask.promise;
    const pages = [];
    let items = 0;
    for (let n = 1; n <= pdf.numPages; n++) {
      const content = await (await pdf.getPage(n)).getTextContent();
      items += content.items.length;
      // Each item is a run of text; hasEOL marks the end of a printed line.
      pages.push(content.items.map((i) => (i.str ?? '') + (i.hasEOL ? '\n' : '')).join(''));
    }
    return { pages, items };
  } finally {
    await loadingTask.destroy();
  }
}
