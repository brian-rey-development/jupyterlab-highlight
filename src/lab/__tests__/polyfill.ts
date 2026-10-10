if (!('DragEvent' in globalThis)) {
  Reflect.set(globalThis, 'DragEvent', class DragEvent extends Event {});
}
