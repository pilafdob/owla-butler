# Mermaid in Obsidian

Put each diagram inside a Markdown fence labelled `mermaid`. Write the diagram source inside the fence so Obsidian renders it in Reading view and Live Preview. Use a flowchart for relationships and decisions, a sequence diagram for interactions, or a timeline for ordered events. Use short, unique IDs and quote labels that contain punctuation. Keep diagrams small enough to read in a note. Do not use image nodes (`img:`), HTML tags other than `<br/>`, or custom CSS (`themeCSS`, `url(...)`): since 1.15 Obsidian draws diagrams with its own Mermaid-compatible library, and OWLA shows diagrams that could load a file from the web as code.

```mermaid
flowchart TD
    Start["Read sources"] --> Check{"Enough evidence?"}
    Check -->|Yes| Draft["Draft note"]
    Check -->|No| Start
```

To link a flowchart node to a vault note, use the note name as its visible label and assign the node the `internal-link` class. For example, `N["Study plan"]` with `class N internal-link;` links to Study plan. Use links only when the target is known. Preserve existing node IDs, directions, edges and links when editing, except where the requested change requires updating them.

Reference: https://obsidian.md/help/advanced-syntax#Diagram
