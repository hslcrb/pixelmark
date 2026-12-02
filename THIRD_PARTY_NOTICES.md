# Third-party notices

PIXELMARK's original source is licensed under the MIT License in `LICENSE`. Third-party code, trained data, and other assets retain their own licenses. The exact installed versions and transitive dependency graph are recorded in `package-lock.json`; their package license files remain authoritative.

## Runtime and development dependencies

| Project | Role | License / source |
| --- | --- | --- |
| Next.js | Static application build | [MIT](https://github.com/vercel/next.js/blob/canary/license.md) |
| React and React DOM | User interface | [MIT](https://github.com/facebook/react/blob/main/LICENSE) |
| Tesseract.js | Web Worker OCR API | [Apache-2.0](https://github.com/naptha/tesseract.js/blob/master/LICENSE) |
| Tesseract.js core / Tesseract | WebAssembly OCR runtime | [Tesseract.js core](https://github.com/naptha/tesseract.js-core), [Tesseract Apache-2.0](https://github.com/tesseract-ocr/tesseract/blob/main/LICENSE) |
| Tesseract language data | Korean and English recognition | [`naptha/tessdata`](https://github.com/naptha/tessdata), Apache-2.0 trained data; the installed `@tesseract.js-data/eng` and `@tesseract.js-data/kor` packages separately declare MIT in their package metadata |
| Motion | State transition animation | [MIT](https://github.com/motiondivision/motion/blob/main/LICENSE.md) |
| Lucide | Interface icons | [ISC](https://github.com/lucide-icons/lucide/blob/main/LICENSE) |
| react-markdown | React Markdown rendering | [MIT](https://github.com/remarkjs/react-markdown/blob/main/license) |
| remark-gfm | GitHub Flavored Markdown tables and lists | [MIT](https://github.com/remarkjs/remark-gfm/blob/main/license) |
| TypeScript, tsx, type declarations | Development and checks | Refer to each installed package's license |
| Cloudflare CLI (`cf`) | Deployment tooling | Refer to the pinned installed package's license |

The build preparation script copies OCR binaries and language files into static output. Preserve the licenses and notices accompanying those files when distributing a standalone bundle. A top-level MIT license does not relicense the OCR runtime or trained data.

The selected language files are the `4.0.0_best_int` Korean and English models from `@tesseract.js-data/kor@1.0.0` and `@tesseract.js-data/eng@1.0.0`. The [naptha/tessdata documentation](https://github.com/naptha/tessdata) identifies this set as integerized Tessdata Best and explains its npm distribution. That repository and [upstream Tessdata Best](https://github.com/tesseract-ocr/tessdata_best/blob/main/LICENSE) carry Apache-2.0 licenses. The npm packages' MIT metadata is recorded separately here; it does not replace the upstream trained-data license.

## 21st.dev component research

### AI Text Loading by Kokonut UI

- Catalog result: `19129`
- Source: <https://21st.dev/@kokonutd/components/ai-text-loading>
- License reported by the retrieved component: MIT
- Adapted location: `components/processing-status.tsx`
- Adaptation: status text enters and exits in response to actual OCR stage events, with reduced-motion support. Timer-driven simulated task cycling is not used.

Original component attribution, retained as supplied:

```text
@author: @kokonutui
@description: AI Text Loading
@version: 1.0.0
@date: 2025-06-26
@license: MIT
@website: https://kokonutui.com
@github: https://github.com/kokonut-labs/kokonutui
```

Upstream project and license: <https://github.com/kokonut-labs/kokonutui>.

The MIT permission terms apply to the adapted portion:

> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.

Copyright remains with the original Kokonut UI authors. The retrieved component header does not specify a separate copyright year or holder beyond the author attribution above.

### Design references, with no source copied

| Reference | Author | Catalog result | Use |
| --- | --- | --- | --- |
| [Image Preview Dropzone](https://21st.dev/@uilayout.contact/components/imgpreview-dropzone) | uilayout.contact | `18045` | Image-first upload and preview interaction |
| [AI Code Editor](https://21st.dev/@aashirzayd/components/ai-code-editor) | aashirzayd | `46904` | Live code workspace and output hierarchy |

These two sources informed the interaction design. Their source code is not redistributed here, and no claim is made that their source licenses permit redistribution. Public catalog access does not by itself grant such permission.
