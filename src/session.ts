import { Work } from "./model";
import { $ } from "./ui";

export const art = $("#art") as HTMLCanvasElement,
  c = art.getContext("2d")!,
  stage = $("#stage");
export let w: Work;
export let pi = 0;
export const cursor = { layer: 0 };
export function selectWork(data: Work) {
  w = data;
}
export function selectPage(index: number) {
  pi = index;
}
export const p = () => w.pages[pi],
  l = () => p().layers[cursor.layer];
