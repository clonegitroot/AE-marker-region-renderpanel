<img src="docs/ae-marker-renderer-icon.png" alt="Marker Region Render icon" width="96" height="96">

# Marker Region Render

**One composition. A whole batch of exports.**

Turn composition markers into separate clips or image sequences in After Effects. Mark each cut, give it a name, and queue the batch with the right output settings for each region.

[**Download v1.0.0 ZIP**](https://github.com/clonegitroot/AE-marker-region-renderpanel/releases/download/v1.0.0/Marker-Region-Render-1.0.0.zip) · [Quick Start PDF](docs/Quick%20Start.pdf) · [Release notes](https://github.com/clonegitroot/AE-marker-region-renderpanel/releases/tag/v1.0.0)

![Composition timeline divided into three exports. Intro covers frames 0–119, Detail covers 120–214, and Outro covers 215–354.](docs/marker-regions.png)

A marker starts a region. The next marker starts the next one, and the final region runs to the end of the comp.

## What you can do

- **Preview the cut list.** Check frame ranges and base filenames before anything goes into the Render Queue.
- **Name a batch consistently.** Add a prefix, a suffix, or padded numbering. The panel adds a suffix when an output name collides.
- **Mix output formats in one pass.** Set a main AE template and up to four keyword rules for regions that need different output settings.
- **Keep it in your workspace.** Dock the panel beside the timeline or Render Queue.

## Install

1. Extract the ZIP and copy `Marker Region Render.jsx` into **Scripts → ScriptUI Panels** in your After Effects installation.
2. Restart After Effects and choose **Window → Marker Region Render**.

The panel targets **After Effects 26**. On macOS, look for **Scripts** inside the After Effects application folder. On Windows, look under **Support Files**. For a floating panel, choose **File → Scripts → Run Script File** and select the JSX. [Adobe’s scripting guide](https://helpx.adobe.com/after-effects/desktop/automate-in-after-effects/automate-animation/scripts.html)

## Queue your first batch

1. Add **composition markers** at your cuts and name them in the **Comment** field.
2. Open the comp and click **Refresh** to review the regions.
3. Choose an output folder and an **AE template**.
4. Click **Queue in AE**, then review the entries in After Effects’ Render Queue.

### Example · ProRes clips and an alpha sequence

Set a ProRes output module as the main AE template. In **Keyword Rules**, set `_alpha` to **PNG Alpha**. With numbering enabled, the batch looks like this:

| Marker comment | Output |
| --- | --- |
| `Intro` | `01_Intro.mov` |
| `Detail_alpha` | Numbered PNG sequence starting with the base name `02_Detail_alpha` |
| `Outro` | `03_Outro.mov` |

Rules match the marker title case-insensitively and run from top to bottom. The first match wins.

## Compatibility and troubleshooting

- **Tested on macOS with After Effects 26.5.** Adobe’s `aerender` produced a 10-frame PNG sequence and a 15-frame ProRes 4444 clip in the same batch.
- **Render crash in the test environment.** Adobe’s Render button reproduced a crash with Animation Composer 4.2.4 on the stack, even with the panel closed. The saved queue completed through `aerender`.
- **Media Encoder handoff is unverified.** Dynamic Link returned `5027::12` during testing. AME uses its own encoding preset. The keyword rules apply to **Queue in AE**. [Adobe’s render queue documentation](https://helpx.adobe.com/after-effects/desktop/render-and-export/basics-of-rendering-and-exporting/basics-rendering-exporting.html)
