// Injected before page scripts: catches the three.js scene, renderer and
// camera, and lets a capture script pin the camera pose for every frame.
(() => {
  const hook = new EventTarget();
  window.__THREE_DEVTOOLS__ = hook;
  window.__cap = { scenes: [], renderers: [], camera: null, pose: null, pixelRatio: null };
  hook.addEventListener("observe", (e) => {
    const obj = e.detail;
    if (obj && obj.isScene) window.__cap.scenes.push(obj);
    if (obj && typeof obj.render === "function" && obj.domElement) {
      window.__cap.renderers.push(obj);
      const original = obj.render.bind(obj);
      obj.render = (scene, camera) => {
        if (scene && scene.isScene && camera && camera.isPerspectiveCamera && !window.__cap.camera)
          window.__cap.camera = camera;
        const pose = window.__cap.pose;
        if (pose && camera === window.__cap.camera) {
          camera.position.set(...pose.position);
          if (pose.fov) camera.fov = pose.fov;
          camera.updateProjectionMatrix();
          camera.lookAt(...pose.target);
          camera.updateMatrixWorld(true);
        }
        return original(scene, camera);
      };
    }
  });
})();
