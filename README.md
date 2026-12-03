# Yeon-Jae Kim — Research Homepage

A concise academic homepage for GitHub Pages. Plain HTML, CSS, and a small theme script; no build step or external dependencies.

## Structure

The homepage presents Yeon-Jae Kim's research, academic background, and contact information in a responsive layout with light and dark themes.

- Profile beside a short biography, interests, and two-line academic history
- Research Vision & Ongoing Work: a three-stage roadmap toward autonomous robotic assembly, with Robot Motion Planning divided into preliminary collision-free planning and current dynamics-aware trajectory generation; contact-rich manipulation and assembly sequence planning remain future directions
- Spotlight cards for VA-Assembly and the KSPE Spring presentation, with its presentation award marked by a star
- Research organized into Spotlight, Manuscripts, Conferences, and Patents, with full author lists
- Research section shortcuts and official conference links
- Contact details

Detailed experience, skills, and the complete research record are available in `assets/documents/CV_Yeonjae_Kim_public.pdf`.

## Files

- `index.html` — page content
- `va-assembly.html` — illustrated VA-Assembly walkthrough, results, and hierarchical assembly
- `va-assembly.css` — guidance-section, figure, and comparison-table styles for VA-Assembly
- `assets/projects/va-assembly/fig-01.svg` through `fig-09.svg` — original paper figures
- `figure-viewer.js` — selects Figures 1–9 in the screen-fitting framework viewer
- `design-automation.html` — KSPE design automation project and conference photographs
- `design-automation.css` — conference project typography, overview block, workflow, and photo layout
- `project.css` — shared project-page layout and Spotlight links
- `style.css` — responsive layout, typography, and light/dark palettes
- `theme.js` — system theme detection and a persistent manual theme toggle
- `research-media.js` — loads roadmap images or videos from their configured paths
- `assets/profile/profile.jpg` — profile photograph
- `assets/projects/va-assembly/framework.svg` — supplied VA-Assembly paper framework for the image viewer
- `framework.html` — responsive, screen-fitting framework viewer
- `assets/projects/design-automation/framework.svg` — KSPE presentation framework
- `design-framework.html` — responsive viewer for the design automation framework
- `assets/archive/concepts/` — unused motion and assembly concept illustrations, retained for reference
- `assets/documents/CV_Yeonjae_Kim_public.pdf` — current CV

## Asset folders

```text
assets/
├── documents/CV_Yeonjae_Kim_public.pdf
├── profile/profile.jpg
├── projects/
│   ├── va-assembly/          # fig-01.svg ... fig-09.svg and framework.svg
│   ├── design-automation/   # framework.svg and presentation.jpg
│   └── robot-motion-planning/ # motion planning framework, demos, and concept SVG
└── archive/concepts/        # unused illustrations; not referenced by the site
```

Keep related images, videos, and project documents together. Use lowercase, hyphenated filenames for new media; retain the public CV filename. The VA-Assembly framework is a separate supplied asset, so it is preserved alongside Figure 1 rather than treated as a duplicate. Archived concept illustrations are not research results.

## Preview and publish

Open `index.html` directly, or run `python -m http.server 8000` from this folder. Publish through the existing GitHub Pages branch; no build step is needed.

Keep research status accurate when updating the page. The VA-Assembly section uses the supplied paper framework. The assembly roadmap distinguishes current trajectory generation research from future contact-rich manipulation and assembly sequence planning. Its status labels follow the Spotlight research types; future stages describe directions rather than completed results.

## Appearance

The page follows the system color scheme until a visitor chooses Light mode or Dark mode in the header. This preference is stored locally in the browser. If storage is unavailable, the toggle still works for the current page. With JavaScript disabled, the system color scheme is used and the toggle is hidden.

## Adding project details

Spotlight cards sit side by side on desktop and stack on narrow screens. Each contains publication details, an Explore project link, and an empty 16:9 media area. Insert an image with descriptive alt text or a video with controls inside the corresponding `spotlight-media` element; add captions when needed. Framework images and full explanations remain on the project pages.

- Expand Overview with the problem and motivation.
- Add a concept figure under Key idea, with descriptive alt text and a caption.
- Extend Method with a step-by-step example, equations, or additional diagrams.
- VA-Assembly follows Overview, View-Aligned Score Guidance, Results, and Applications. Eight paper figures (1–4 and 6–9) and the numerical comparison remain visible in their relevant sections; the multi-view aggregation section with Figure 5 and the late-stage refinement section are omitted. The guidance section follows the paper's terminology; the page uses the same 960px content width, centered section headings, and topic spacing as the conference page. The Abstract reproduces arXiv:2611.20788v1 verbatim, with whitespace normalized into one paragraph in its shaded block. Explanatory body paragraphs have no inline bold emphasis. Keep captions, numerical comparisons, and evaluation qualifications synchronized with arXiv:2611.20788v1 when updating them.
- The KSPE project introduces the framework in prose, then groups Product Specification, Asset Generation, and 3D Part Arrangement under Methodology. System Demonstration groups the complete coffee-grinder design pipeline and bicycle variants with different inputs. Application connects design to process planning and production. Descriptions appear directly above their figures and videos with matching widths (960px maximum throughout the page). Product Specification and Asset Generation sit side by side within a 960px group, stacking below 850px; each column uses the same width for its text and figure. Major topic headings are centered, with generous spacing and no section divider lines.
- Add paper, slides, or other published material to Resources as it becomes available.

The KSPE project page includes `assets/projects/design-automation/presentation.jpg` and an award ceremony photo placeholder. Replace the `conference-photo-placeholder` element with an image when the award photo is available; keep its figure caption.

The research vision starts with a compact three-column overview. The Autonomous Robotic Assembly goal sits above the cards, with a shared connector branching down to all three stages. The expanded ongoing-work section follows the roadmap inside a shared dashed-border panel without a repeated section heading. A downward arrow connects the center of the Stage 01 card to this panel; it is hidden when the roadmap stacks on mobile. The roadmap cards show the concept illustrations without captions or detail links; Stage 03 shows two numbered operations and a result in each row: bearing insertion then ring installation succeeds, while reversing the order blocks insertion. Motion arrows and check/cross symbols communicate the difference without explanatory labels. The ongoing-work cards sit side by side with equal heights on desktop: Current focus on the left and Preliminary work on the right. Each card places its description above its media. The current-work SVG retains conceptual alt text and description; the preliminary card shows static- and dynamic-environment simulations stacked vertically, with a shared maximum width of 420px and their original aspect ratios. The framework image is retained in assets but not displayed. The cards stack below 900px. Video captions use regular-weight Static environment and Dynamic environment labels.

Motion-planning assets are in `assets/projects/robot-motion-planning/`. Original files are preserved. The following derived excerpts are available; the homepage displays both examples:

- `collision-free-static-demo.mp4`: 52–60 seconds of `collision-free_static.mp4`.
- `collision-free-dynamic-demo.mp4`: 60–69 seconds of `collision-free_dynamic.mp4`.
- Both use the crop `1720:780:100:140`, preserving the plots and robot simulation while removing outer whitespace. Matching JPEG posters come from 56 and 64 seconds. Videos use H.264, native proportions, controls, and no autoplay.

Replace each video's `source` and `poster` in `index.html` to update the demonstrations. The SVG can be replaced with actual current-work media when available. `research-media.js` remains available for any future `.study-media[data-media-src]` slots.

## KSPE presentation media

All conference assets are in `assets/projects/design-automation/`:

- `KSPE_2026_Conference_Presentation_Kim_Yeonjae.pdf`: source presentation for the explanations; no public slide button is displayed.
- `product_specification.svg`, `asset_generation.svg`, and `3D_part_arrangement.png`: original method figures, displayed without cropping and linked to their full-size files.
- `multi-vairant_bikes.mp4` and `coffee_grinder.mp4`: original supplied videos, preserved unchanged. The coffee grinder source also contains unrelated demonstrations.
- `manufacturing_pipeline.mp4`: updated supplied manufacturing demonstration (December 3, 2026), preserved as the 1920×1080 source for Application. The previous manufacturing excerpts and posters have been removed.
- `manufacturing-pipeline-cropped.mp4`: the full updated manufacturing video, cropped to 1808×882 at x=56, y=100 to remove exterior whitespace. Application uses this version.
- `coffee-grinder-design-cropped.mp4`: 69.5–80.0 seconds of `coffee_grinder.mp4`, cropped to 1604×738 at x=158, y=172.
- `bicycle-variants-cropped.mp4`: the full bicycle demonstration, cropped to 1750×838 at x=84, y=118.
- Matching `*-cropped-poster.jpg` files use source frames at 70 and 5 seconds, respectively, with the same crop rectangles.

Cropped videos are H.264/yuv420p with fast-start metadata. The player uses each video's native width and height rather than a forced 16:9 box. Crops remove only outside whitespace; diagrams, labels, and moving content remain visible. Earlier coffee-grinder and bicycle excerpts and posters are retained but are no longer referenced by the page. The award-photo placeholder remains available.
