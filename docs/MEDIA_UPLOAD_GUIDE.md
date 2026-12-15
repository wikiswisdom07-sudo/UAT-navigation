# Campus Photos & Website Images Guide

Administrators manage all photographs in **Photos & Website Images** (`/admin-nav/media`) or directly while creating/editing a campus place or running Guided Campus Mapping.

## Camera vs. Gallery Photo Picker
Every photo upload field provides two separate buttons:
- **Take Photo**: Opens your phone's rear camera directly (`capture="environment"`).
- **Choose From Gallery**: Opens your phone or computer file gallery without forcing the camera (`capture` omitted).

Selecting a photo shows an instant preview along with **Retake**, **Choose Another**, and **Remove** buttons. Removing or replacing a photo resets the underlying input so you can re-select a file with the same filename cleanly.

## Supported Image Formats & Limits
- Supported web formats: **JPEG (`.jpg`, `.jpeg`)**, **PNG (`.png`)**, and **WebP (`.webp`)**.
- Maximum input size before browser compression: **15 MB** (compressed and resized up to `1600px` wide; final upload max **5 MB**).
- **iPhone HEIC/HEIF photos**: Most desktop and Android browsers cannot decode `.heic` photos on Canvas. If an HEIC/HEIF file is chosen, UAT Navigate stops early with instructions to switch your iPhone camera format to **Most Compatible (JPEG)** or share/convert the image as JPEG/PNG before uploading.
- **Privacy (EXIF Stripping)**: Every photo is re-encoded in your browser via HTML5 Canvas before upload so GPS coordinates, device identifiers, and camera EXIF metadata are stripped automatically.

## Uploading Website Images (`/admin-nav/media?tab=landing`)
The **Website Images** tab controls the public homepage hero image, authorized University Crest, and campus showcase cards:
1. Find the slot card (e.g., **Homepage Hero Photo**, **Authorized University Crest**, or **Campus Showcase 1–3**).
2. Click **Upload Image** (or **Replace Image**) right on that card to open the file picker immediately and preview the selected image in the editor below.
3. Review the title and accessibility alt text, then click **Upload Draft Image** or **Upload & Publish to Website**.
4. For the **Authorized University Crest**, confirm institutional authorization (**Authorize Crest**) before publishing.
5. Draft images remain in the private `campus-photos-draft` bucket until published to `campus-photos-published`.
