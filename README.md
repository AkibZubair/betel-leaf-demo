# Betel Leaf Study

Browser demo for the East West University CSE400C study **Multi-Scale Macro–Micro Feature Fusion for Betel Leaf Health Classification**.

## Publish on GitHub Pages

1. Extract this download. Open the folder that contains `index.html`.
2. Create a public GitHub repository, for example `betel-leaf-demo`. In the repository, use **Add file → Upload files**. Drag in the extracted **contents** and commit them. Keep the folders intact, especially `assets`. The repository's top level should contain `index.html` and `classifier.html`.
3. Open **Settings → Pages**. Under **Build and deployment**, pick **Deploy from a branch**, select **main** and **/(root)**, then click **Save**. Wait for GitHub to show **Visit site**.
4. Open the site, click **Try the classifier**, load a study example, and select **Classify leaf**. To run E1 on that example, select **Clear microscope photos** before classifying.

All files are below the GitHub browser upload limit. The export includes the weights and the browser runtime. A public repository makes the demo photos and model files downloadable. Edit the four blank email fields in `contacts.js` to add contact links in About.

## Run a live demonstration

Use the GitHub Pages URL in a current browser. The first classification loads roughly 100 MB of model and runtime files. Run one prediction before presenting to warm up the browser tab. A nine-view prediction processes ten images and takes longer than a macro-only prediction. Speed depends on the device.

Photos you select are decoded and processed inside the browser. The site has two HTML pages, one stylesheet, and vanilla JavaScript. Opening the HTML by double-clicking it displays the pages. For classification, open the GitHub Pages URL so the browser can load its worker and model files.

## Study and model details

| Selected inputs | Classifier |
| --- | --- |
| One whole-leaf photo | E1 |
| One whole-leaf photo and nine microscope views | E4 |
| One whole-leaf photo and one to eight microscope views | E4, using the mean of the available views. Marked experimental. |

This demo uses the full Notebook 2 release of the 448 × 448 DINOv2 ViT-S/14 encoder and the saved five-fold ensembles for E1 and E4. They were converted to ONNX. Each result uses the average unhealthy probability across the five folds and the study's 0.5 decision threshold. Confidence is the ensemble probability assigned to the displayed visual class. Browser image decoding and resizing can introduce small differences from notebook scores.

Use a plain white background and upload microscope photos from the same leaf. The study uses visual labels and a holdout drawn from the same collection. Independent evaluation is needed for new collection conditions, and botanical or lab testing is needed for a diagnosis.

## Third-party assets

- DINOv2 ViT-S/14 by Meta, distributed via [timm](https://huggingface.co/timm/vit_small_patch14_dinov2.lvd142m). The bundled encoder is converted from the study checkpoint to ONNX with its raw weights split into parts for browser upload. See [Apache 2.0 license](licenses/DINOv2-Apache-2.0.txt) and [upstream project](https://github.com/facebookresearch/dinov2).
- [ONNX Runtime Web 1.31.1](https://www.npmjs.com/package/onnxruntime-web/v/1.31.1) by Microsoft. See [MIT license](licenses/ONNX-Runtime-MIT.txt) and [third-party notices](licenses/ONNX-Runtime-Third-Party-Notices.txt).
- Example leaf images come from the CSE400C project collection.
