# IoB2M crack inspection desk
**Note: This work is part of applied soft computing paper review**

**Camera example**
<img width="2526" height="1424" alt="image" src="https://github.com/user-attachments/assets/561e3e9b-ce74-447d-b8fe-ea160ad51423" />
**Image offline example**
<img width="2398" height="1254" alt="image" src="https://github.com/user-attachments/assets/d8bfb6f3-cb1a-48c8-9e78-a8af3a8206f6" />


**[Open the crack inspection GUI](https://alimmayya.github.io/IoB2M-Field-Desk/)** · **[Open the camera view](https://alimmayya.github.io/IoB2M-Field-Desk/live.html)**

Choose a field photograph or open your own image. The selected networks run in your browser and draw the predicted cracks in blue. Visitors can use the public site without a GitHub account, Python, or an app installation. The browser loads the model files from this site on first use. Images opened from your device, camera frames, edits and measurements stay in the browser.

## Try one photograph

1. Open the GUI. The first field photograph runs with the DeepCrack-trained IoB2M residual fusion model, seed 0. Wait for **Prediction ready**.
2. Select a different model or training source to compare its overlay on the same photo. The decision threshold starts at its saved source-validation value. Use the slider to change it or **Use model default** to restore it.
3. Choose **Select rectangle** and drag across the photo to segment a region. **Full image** returns to the complete photograph.
4. Choose **Start from model** to edit a copy of the prediction, **Start blank** to draw a reference, or **Load reference PNG** to use an existing mask. Brush and erase pixels, then select **Difference overlay**. Dice, IoU, precision, recall and the pixel counts update for the region. Scores against a model-assisted correction describe agreement with that correction.
5. Save the reference PNG, model mask, score map or overlay. Export a CSV or JSON inspection record for the selected image and region. Save any edits you want to keep before closing the tab.

## Models, measurements and camera

The two training sources are **Rissbilder** and **DeepCrack**. Seeds 0, 1 and 2 retain their own selected checkpoints, fusion parameters and thresholds. The model menu contains 61 source–seed–method combinations across the two sources.

| Menu choice | What it runs |
|---|---|
| IoB2M with residual fusion | The learned residual head on the two selected networks |
| IoB2M minimum and same-pair mean | The pixelwise minimum or arithmetic mean of the same pair |
| Three IoB2M logistic variants | Pixelwise scores and logits, then local means, then grayscale contrast |
| Single-network controls | The residual or logistic control on the first-ranked member |
| Individual networks | Each selected member and the EfficientNetB0 baseline for that run |

This web edition focuses on the IoB2M pairs, enhancements and matched controls. The separate six-network weighted ensemble and other unselected individual baselines are available in the full Python experiment environment.

The gallery contains web copies of all 148 mobile field photographs supplied by Ali M. Mayya, with the longest edge limited to 1,440 pixels and original filenames preserved. Select **Open local photo** to inspect an original-resolution file. Use JPEG, PNG or WebP, up to 20 MB and 32 megapixels. Each selected image or region is resized to the trained model grid of 448 × 448. The editing grid preserves aspect ratio and has a maximum side of 960 pixels.

The measurements panel reports crack coverage, projected area, skeleton length, mean width and connected regions. Mean width is area divided by centerline length. Values use the pixels of the opened image. To display millimetres, use the ruler on a known length in the same surface plane or enter millimetres per pixel. Gallery resizing changes the pixel scale, so calibrate on the version being inspected.

For a live view, open **Live camera** and grant camera access. Frames are processed one at a time. Speed depends on the device and selected model. A current desktop Chrome or Edge browser is a practical starting point, especially for larger models.

[GitHub Pages publishing instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Authors

Ali M. Mayya and Nizar Faisal Alkayem. The authors developed the GUI with assistance from ChatGPT.

## Important
Any usage of the images or the tool should cite the repository and the paper.
