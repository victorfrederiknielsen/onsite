// The design bases (T-027, ADR 0010): a short written guide per base, and
// the packages of the base that the plugin looks for in the app's
// package.json. Onsite ships no component files: the agent builds the
// look from the guide, with the app's own styling when a package is not
// installed. Each guide stays under about 60 lines.

import type { DesignBase } from "@onsite/core";

export interface BaseGuide {
  /** The packages of the base that the agent may import from when the app lists them. */
  packages: readonly string[];
  /** The guide, in plain language, for the system prompt. */
  guide: string;
}

const SHADCN = `Look: quiet, neutral and dense. Grey neutrals, one primary colour, thin borders, small shadows. The content leads; the chrome stays quiet.

Spacing: a 4 px grid. Use 4, 8, 12, 16, 24, 32 and 48 px. Inside a control: 8 px gap. Card padding: 24 px (16 px when dense). Between form fields: 16 px. Between a label and its control: 8 px. Between sections: 24 to 32 px.

Radius: a base radius of 10 px. Cards and dialogs: 12 px. Buttons, inputs and selects: 8 px. Badges: 6 px or fully round. Checkboxes: 4 px.

Type: the app's font; else the system sans-serif stack. Body: 14 px on a 20 px line, weight 400. Small and muted text: 12 to 13 px. Labels: 14 px, weight 500. Card titles: 16 px, weight 600, line height 1. Page titles: 24 px, weight 600, letter spacing -0.025em (30 px for a hero heading). Numbers in tables use tabular figures.

Colour, when the app has no brand colours of its own:
- Light: background #ffffff, text #09090b, muted surface #f4f4f5, muted text #71717a, border and input #e4e4e7, primary #18181b with text #fafafa, secondary #f4f4f5 with text #18181b, destructive #dc2626, focus ring #a1a1aa.
- Dark: background #09090b, text #fafafa, muted surface #27272a, muted text #a1a1aa, border rgba(255,255,255,0.1), primary #e4e4e7 with text #18181b, destructive #f87171.
- One primary action per view. Colour carries meaning: status goes in badges, not in backgrounds of whole cards.

Borders and shadows: 1 px solid borders in the border colour. Cards: a border and a small shadow (0 1px 2px rgba(0,0,0,0.05)). Menus and popovers: a medium shadow (0 4px 6px -1px rgba(0,0,0,0.1)). Dialogs: a large shadow. No gradients, no heavy shadows.

Components:
- Button: height 36 px (small 32 px, large 40 px), padding 0 16 px (small 12 px), 14 px text, weight 500, 8 px gap, 16 px icons. Variants: default (primary fill), secondary, outline (border on the background), ghost (no border, muted surface on hover), destructive, and link (underline on hover). An icon-only button is 36 × 36 px.
- Input and select: height 36 px, padding 4 px 12 px, a 1 px input border, 8 px radius, 14 px text, muted placeholder. The label sits above (14 px, weight 500). Help or error text sits below (13 px); an error is in the destructive colour.
- Card: border, 12 px radius, small shadow, 24 px padding. Header (title 16 px weight 600, description 14 px muted, 6 px apart), then content, then a footer with its actions on the right. 24 px between the parts.
- Badge: 12 px text, weight 500, padding 2 px 8 px, 6 px radius. Variants: default, secondary, outline and destructive.
- Table: full width, 14 px text. Header row 40 px tall, muted text, weight 500, left aligned. Cells: 8 px padding. A 1 px border between rows; a muted row on hover. Numbers align right.
- Dialog: centred, at most 512 px wide, 24 px padding, 12 px radius, 16 px gap, an overlay of black at 50%. Title 18 px weight 600; description muted. Footer actions align right, the primary action last. A 16 px close icon at the top right.
- Tabs: a muted track (8 px radius, 3 px padding); the active tab sits on the background with a small shadow.

States:
- Hover: the primary fill at 90% opacity; secondary at 80%; outline and ghost get the muted surface.
- Focus: only for keyboard focus (:focus-visible). A 3 px ring in the ring colour at 50% opacity, and the border in the ring colour. Never remove focus without a replacement.
- Disabled: 50% opacity, no pointer events, no hover.
- Invalid: the border and the ring in the destructive colour.
- Transitions: colour and shadow, 150 ms.

Icons: Lucide. A 24 × 24 view box, stroke currentColor, stroke width 2, round caps and joins, no fill. 16 px in buttons, inputs and menus; 20 px in navigation; 24 px on their own. As inline SVG: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"> with Lucide's own paths. An icon-only button gets an aria-label.

Packages: with tailwindcss, write Tailwind utilities (such as h-9 px-4 rounded-md text-sm font-medium) and use the app's theme tokens (such as bg-primary and text-muted-foreground) when the app defines them. When the app has shadcn components (often in components/ui), use them and do not write new copies. With lucide-react, import icons by name, such as import { Plus } from "lucide-react".`;

const RADIX = `Look: calm, precise and balanced. One accent colour on a grey that matches it, soft tinted surfaces, small radii and clear type steps.

Spacing: the Radix space scale. Step 1 is 4 px, 2 is 8 px, 3 is 12 px, 4 is 16 px, 5 is 24 px, 6 is 32 px, 7 is 40 px, 8 is 48 px and 9 is 64 px. Inside a control: 8 px gap. Card padding: 12 px (size 1), 16 px (size 2) or 24 px (size 3). Between form fields: 12 to 16 px. Between sections: 32 to 48 px.

Radius (the "medium" setting): step 1 is 3 px, 2 is 4 px, 3 is 6 px, 4 is 8 px, 5 is 12 px and 6 is 16 px. Small controls use step 1 or 2; default controls use step 2 (4 px); large controls use step 3; cards use step 4 (8 px); dialogs use step 5 or 6.

Type: the app's font; else the system sans-serif stack. Sizes with line heights: 1 is 12/16 px, 2 is 14/20 px, 3 is 16/24 px, 4 is 18/26 px, 5 is 20/28 px, 6 is 24/30 px, 7 is 28/36 px, 8 is 35/40 px and 9 is 60/60 px. Weights: 400 regular, 500 medium, 700 bold. Body text: size 2 or 3. Labels: size 2, weight 500. Card titles: size 3 or 4, weight 700. Page titles: size 6 to 8, weight 700, letter spacing -0.01em to -0.025em.

Colour: each colour is a 12-step scale. Steps 1 and 2: app and subtle backgrounds. Steps 3, 4 and 5: component backgrounds at rest, on hover and when pressed. Steps 6, 7 and 8: subtle borders, control borders, and borders on hover or focus. Steps 9 and 10: solid fills and their hover. Step 11: low-contrast text. Step 12: high-contrast text. When the app has no brand colours of its own:
- Accent indigo: 3 #edf2fe, 4 #e1e9ff, 6 #c1d0ff, 8 #8da4ef, 9 #3e63dd, 10 #3358d4, 11 #3a5bc7, 12 #1f2d5c.
- Grey slate: 1 #fcfcfd, 2 #f9f9fb, 3 #f0f0f3, 4 #e8e8ec, 6 #d9d9e0, 7 #cdced6, 8 #b9bbc6, 9 #8b8d98, 11 #60646c, 12 #1c2024.
- Dark slate: 1 #111113, 2 #18191b, 3 #212225, 4 #272a2d, 6 #363a3f, 7 #43484e, 11 #b0b4ba, 12 #edeef0. Dark indigo 9 stays #3e63dd; 11 is #9eb1ff.
- Status: red 9 #e5484d, green 9 #30a46c, amber 9 #ffc53d with dark text.
- Panels sit on step 1 or white; text is step 12, secondary text step 11.

Borders and shadows: 1 px borders in grey step 6 (subtle) or 7 (controls). Cards: a 1 px grey border, or a soft shadow (0 0 0 1px rgba(0,0,0,0.05), 0 1px 3px rgba(0,0,0,0.06)). Menus and popovers: 0 12px 32px -16px rgba(0,0,0,0.3) with a 1 px outline. Dialogs: a larger shadow of the same kind.

Components:
- Button: size 1 is 24 px tall with 8 px padding and 12 px text; size 2 (default) is 32 px tall with 12 px padding, 14 px text, weight 500, 8 px gap; size 3 is 40 px tall with 16 px padding and 16 px text. Variants: solid (accent 9, white text), soft (accent 3, text accent 11), surface (accent 2 with an accent 7 border), outline (accent 8 border, text accent 11), ghost (no fill; accent 3 on hover), and classic (solid with a raised shadow).
- Text field and select: size 2 is 32 px tall, 8 px padding, 4 px radius, 14 px text, a grey 7 border on a white or grey 1 surface. The label sits above (size 2, weight 500); help text sits below (size 1, grey 11).
- Card: 8 px radius, grey border or soft shadow, 16 px padding, 12 px gap between its parts.
- Badge: size 1 is 20 px tall, 12 px text, weight 500, padding 0 6 px, 3 px radius. Variants: soft (accent 3 fill, accent 11 text), solid, surface and outline. Use the status colours for status.
- Table: 14 px text. Header cells weight 500, grey 12. Rows 44 px tall (size 2) with 12 px cell padding and a grey 6 line between rows. Numbers align right.
- Dialog: centred, max 450 to 600 px wide, 24 px padding, 12 px radius, an overlay of black at about 40%. Title size 5, weight 700; description size 2, grey 11. Actions align right with 12 px between them: Cancel as soft grey, then the main action as solid.

States:
- Hover: one step up the scale (solid 9 to 10; soft 3 to 4; ghost none to 3).
- Pressed: one more step (soft 4 to 5).
- Focus: a 2 px outline in accent 8 with a 2 px offset, on :focus-visible only.
- Disabled: grey 3 fill, grey 8 text, cursor not-allowed, no hover.
- Invalid: the border in red 8, help text in red 11.

Icons: Radix Icons. A 15 × 15 view box, filled shapes in currentColor (fill-rule evenodd), shown at 15 or 16 px. 16 px in buttons and fields; 20 px in navigation. As inline SVG: <svg width="15" height="15" viewBox="0 0 15 15" fill="none" aria-hidden="true"> with Radix Icons' own path and fill="currentColor". An icon-only button gets an aria-label.

Packages: import Radix Themes components (such as Button, Card and Flex from "@radix-ui/themes") only when the app already wraps its root in <Theme> and imports "@radix-ui/themes/styles.css"; else reproduce the look. With @radix-ui/react-icons, import icons by name, such as import { PlusIcon } from "@radix-ui/react-icons".`;

const MATERIAL = `Look: Material 3. Tonal surfaces, rounded shapes, generous touch targets and clear state layers. Colour roles, not raw colours: each fill has its own "on" colour for text.

Spacing: a 4 px grid, mostly 8 px steps: 4, 8, 12, 16, 24, 32 and 48 px. Page margins: 16 px on phones, 24 px on larger screens. Card padding: 16 px. Between form fields: 16 to 24 px. Touch targets: at least 48 × 48 px.

Shape: extra small 4 px, small 8 px, medium 12 px, large 16 px, extra large 28 px, and full (round). Buttons and badges: full. Text fields: 4 px (top corners only when filled). Chips: 8 px. Cards: 12 px. Floating action buttons: 16 px. Dialogs and bottom sheets: 28 px.

Type: the app's font; else Roboto, then the system sans-serif stack. Sizes as size/line height, weight:
- Display: 57/64, 45/52, 36/44, weight 400. Headline: 32/40, 28/36, 24/32, weight 400.
- Title large 22/28 weight 400; title medium 16/24 weight 500; title small 14/20 weight 500.
- Body large 16/24, body medium 14/20, body small 12/16, weight 400.
- Label large 14/20, label medium 12/16, label small 11/16, weight 500.
Body text is body medium or large. Buttons use label large. Page titles use headline small or medium.

Colour roles, when the app has no brand colours of its own (the baseline scheme):
- Light: primary #6750a4, on primary #ffffff, primary container #eaddff, on primary container #4f378b, secondary container #e8def8, on secondary container #4a4458, surface #fef7ff, on surface #1d1b20, on surface variant #49454f, outline #79747e, outline variant #cac4d0, error #b3261e.
- Light surface containers: lowest #ffffff, low #f7f2fa, default #f3edf7, high #ece6f0, highest #e6e0e9.
- Dark: primary #d0bcff, on primary #381e72, primary container #4f378b, on primary container #eaddff, surface #141218, on surface #e6e0e9, on surface variant #cac4d0, outline #938f99, outline variant #49454f, surface containers #0f0d13 to #36343b, error #f2b8b5.
- Text on a fill always uses that fill's "on" role.

Elevation: prefer a higher surface container over a shadow. Level 1 shadow: 0 1px 2px rgba(0,0,0,0.3), 0 1px 3px 1px rgba(0,0,0,0.15). Level 2: 0 1px 2px rgba(0,0,0,0.3), 0 2px 6px 2px rgba(0,0,0,0.15). Level 3: 0 1px 3px rgba(0,0,0,0.3), 0 4px 8px 3px rgba(0,0,0,0.15). Dividers: 1 px outline variant.

Components:
- Button: 40 px tall, full radius, padding 0 24 px (16 px on the icon side when it has an icon), label large, 8 px gap, 18 px icon. Variants: filled (primary), tonal (secondary container), outlined (1 px outline border, primary text), text (primary text, 12 px padding) and elevated (surface container low, level 1). One filled button per view.
- Text field: 56 px tall, 16 px side padding, body large text. Outlined: 1 px outline border, 4 px radius, 2 px primary border on focus, the label floats into the border. Filled: surface container highest, top corners 4 px, a 1 px on surface variant line at the bottom, 2 px primary on focus. Supporting text: body small, 4 px below, 16 px in.
- Card: 12 px radius, 16 px padding. Elevated (surface container low, level 1), filled (surface container highest) or outlined (surface with a 1 px outline variant border).
- Chip (for tags and filters): 32 px tall, 8 px radius, 1 px outline variant border, label large, 16 px padding. A selected chip fills with secondary container.
- Badge: a 6 px error dot, or a 16 px tall pill with label small on error.
- Table and list: rows 52 to 56 px tall (72 px with two lines), 16 px cell padding, body medium, header in title small, 1 px outline variant dividers. Numbers align right.
- Dialog: surface container high, 28 px radius, 24 px padding, 280 to 560 px wide, a scrim of black at 32%. Title in headline small; text in body medium, on surface variant. Actions are text buttons, right aligned, 8 px apart.

States: a state layer over the element in its content colour. Hover 8%, focus 10%, pressed 10%, dragged 16%. Focus also shows a 3 px outline in secondary with a 2 px offset, on :focus-visible only. Disabled: the container is on surface at 12%, the content on surface at 38%, no state layer.

Icons: Material Symbols Outlined, weight 400, no fill, grade 0, optical size 24. 24 px by default; 18 px in buttons; 20 px in dense lists. As inline SVG: <svg width="24" height="24" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"> with the symbol's own path. An icon-only button gets an aria-label.

Packages: with @material/web, use its elements (such as md-filled-button and md-outlined-text-field) when the app already imports them. With @mui/material, use its components and set the numbers above with the sx prop on the elements you change; do not change the app's theme unless the developer asks. With @mui/icons-material, import the Outlined icons, such as AddOutlined. With material-symbols and its CSS imported, write <span className="material-symbols-outlined">add</span>.`;

/** The guide and the packages of each base. */
export const DESIGN_GUIDES: Readonly<Record<DesignBase, BaseGuide>> = {
  shadcn: {
    packages: [
      "tailwindcss",
      "lucide-react",
      "class-variance-authority",
      "clsx",
      "tailwind-merge",
      "@radix-ui/react-slot",
      "@radix-ui/react-dialog",
    ],
    guide: SHADCN,
  },
  radix: { packages: ["@radix-ui/themes", "@radix-ui/react-icons"], guide: RADIX },
  material: {
    packages: ["@material/web", "@mui/material", "@mui/icons-material", "material-symbols"],
    guide: MATERIAL,
  },
};

/** The packages of a base that the plugin looks for in the app's package.json. */
export function basePackages(base: DesignBase): readonly string[] {
  return DESIGN_GUIDES[base]?.packages ?? [];
}
