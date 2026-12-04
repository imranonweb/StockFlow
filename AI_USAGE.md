# AI Usage Documentation — StockFlow

This document maintains an honest, milestone-by-milestone record of how AI assistance was used while developing **StockFlow – Smart Inventory & Order Management System**.

---

## 1. Meaningful Prompts Used

1. **Architecture & Master Planning (Milestone 0)**
   > *"Plan StockFlow step by step like a senior developer using strictly HTML5, CSS3, Vanilla JS (ES6+), and LocalStorage. Separate pure business logic from DOM rendering, centralize LocalStorage, enforce all order/inventory invariants, include Dark Mode as a bonus feature, and organize into clean committable milestones."*
2. *(Additional prompts will be logged as Milestones 2–10 are implemented.)*

---

## 2. Examples of AI-Generated Code Used

### Milestone 1 — FOUC-Free Theme Boot & CSS Token Architecture
- Used an inline pre-render `<script>` in `index.html` to read `stockflow_v1_theme` from `localStorage` (falling back to `prefers-color-scheme`) and apply `data-theme` to `<html>` before stylesheets paint.
- Structured CSS tokens in `css/tokens.css` using `:root` for the light SaaS default and `[data-theme="dark"]` overrides so all views inherit dark mode automatically without duplicating component styles.

---

## 3. Modifications Made to AI-Generated Code

- *(Will be updated as code is reviewed, customized, and refined across milestones.)*

---

## 4. How Generated Code Was Tested

- **Milestone 1**: Verified HTML semantic structure, CSS token cascade in light/dark themes, and local static rendering checks before committing.
- *(Automated `node --test` unit test results and browser QA findings will be recorded in Milestones 2–10.)*

---

## 5. Incorrect AI Suggestion & How It Was Handled

- *(Will be honestly documented whenever an AI mistake, edge-case bug, or flawed assumption is caught during development and testing.)*
