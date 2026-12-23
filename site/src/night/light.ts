// What the shiny things on the set see: a dark studio with a cool window, a warm lamp and a pale street.
import { BackSide, BoxGeometry, Color, Mesh, MeshBasicMaterial, PlaneGeometry, PMREMGenerator, Scene, type Texture, type WebGLRenderer } from "three";

export function setLight(renderer: WebGLRenderer): Texture {
  const scene = new Scene();
  scene.add(new Mesh(new BoxGeometry(20, 20, 20), new MeshBasicMaterial({ color: new Color(0.035, 0.05, 0.045), side: BackSide })));
  const panel = (color: Color, w: number, h: number, x: number, y: number, z: number): void => {
    const mesh = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color, side: BackSide }));
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    mesh.rotateY(Math.PI);
    mesh.material.side = 2;
    scene.add(mesh);
  };
  panel(new Color(1.5, 1.75, 1.7), 7, 7, -6, 7, 6);
  panel(new Color(3.2, 2.1, 1.1), 3, 3, 7, 4, 4);
  panel(new Color(0.7, 0.9, 0.85), 12, 2, 0, 3, -9);
  panel(new Color(0.3, 0.2, 0.14), 18, 18, 0, -9, 0);
  const maker = new PMREMGenerator(renderer);
  const made = maker.fromScene(scene, 0.03).texture;
  maker.dispose();
  return made;
}
