import * as THREE from 'three'
import {
  objLoader,
  gltfLoader,
  fbxLoader,
  stlLoader,
  colladaLoader,
} from '@/util/threeLoaders.js'

export default {
  methods: {
    toggleLoadObjectDialog() {
      this.showLoadObjectDialog = !this.showLoadObjectDialog;
    },
    loadCustomObject() {
      if (!this.objFile) {
        alert('Please select an OBJ file');
            return;
        }
  
      // Create a URL for the uploaded file
      const fileURL = URL.createObjectURL(this.objFile);
  
      // Load the OBJ file using the existing objLoader
      objLoader.load(fileURL, (root) => {
        if (!this.scene) {
          URL.revokeObjectURL(fileURL);
          return;
        }
  
        // Set up the object properties
        root.position.set(
          parseFloat(this.objPosition.x),
          parseFloat(this.objPosition.y),
          parseFloat(this.objPosition.z)
        );
  
        // Set scale
        const scale = parseFloat(this.objScale);
        root.scale.set(scale, scale, scale);
  
        // Apply material to all meshes in the object
        root.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            // Create a material with the selected color
            child.material = new THREE.MeshPhongMaterial({
              color: new THREE.Color(this.objColor),
              shininess: 30,
              transparent: false,
              opacity: 1.0
            });
  
            // Enable shadows
            child.castShadow = true;
            child.receiveShadow = true;
          }
        });
  
        // Generate a unique key for this object
        const objKey = `custom_obj_${Date.now()}`;
  
        // Store the mesh in the meshes object
        this.meshes[objKey] = root;
  
        // Track this custom object
        this.customObjects.push({
          id: objKey,
          name: this.objFile.name,
          position: { ...this.objPosition },
          scale: this.objScale,
          color: this.objColor
        });
  
        // Add the object to the scene
        this.scene.add(root);
  
        // Render the scene
        this.renderer.render(this.scene, this.camera);
  
        // Clean up the URL
        URL.revokeObjectURL(fileURL);
  
        // Close the dialog
        this.showLoadObjectDialog = false;
  
        // Reset the file input
        this.objFile = null;
  
        // Log success
        console.log('Custom object loaded successfully', objKey);
      },
      // Progress callback
      (xhr) => {
        console.log((xhr.loaded / xhr.total * 100) + '% loaded');
      },
      // Error callback
      (error) => {
        console.error('Error loading the OBJ file', error);
        alert('Error loading the OBJ file: ' + error.message);
        URL.revokeObjectURL(fileURL);
      });
    },
    isObjectVisible(id) {
      // Check if the object exists in the meshes
      if (this.meshes[id]) {
        return this.meshes[id].visible;
      }
      return false;
    },
    toggleObjectVisibility(id) {
      // Toggle visibility of the custom object
      if (this.meshes[id]) {
        this.meshes[id].visible = !this.meshes[id].visible;
        // Force a render update
        this.renderer.render(this.scene, this.camera);
      }
    },
    removeCustomObject(id) {
      // Remove the object from the scene
      if (this.meshes[id]) {
        this.scene.remove(this.meshes[id]);
  
        // Remove from meshes object
        delete this.meshes[id];
  
        // Remove from customObjects array
        this.customObjects = this.customObjects.filter(obj => obj.id !== id);
  
        // Force a render update
        this.renderer.render(this.scene, this.camera);
  
        // Close the manager if no objects remain
        if (this.customObjects.length === 0) {
          this.showCustomObjectsManager = false;
        }
      }
    },
    handleModelFileSelect(event) {
      const files = event.target.files;
      if (files.length > 0) {
        const file = files[0];
        const fileURL = URL.createObjectURL(file);
        const fileExtension = file.name.split('.').pop().toLowerCase();
  
        // Function to handle loaded model
        const processModel = (model, type) => {
          // Generate a unique key for this object
          const objKey = `custom_obj_${Date.now()}`;
  
          // Create default object properties
          const newObject = {
            id: objKey,
            name: file.name,
            position: { x: 0, y: 0, z: 0 },
            rotation: { x: 0, y: 0, z: 0 },
            scale: 1,
            color: '#ffffff',
            opacity: 1.0,
            type: type,
            mesh: model
          };
  
          // For GLTF/GLB models that might come with their own materials
          const preserveMaterials = type === 'gltf' || type === 'glb';
  
          // Handle different model types
          if (type === 'stl') {
            // STL comes as geometry, needs to be converted to mesh
            const material = new THREE.MeshPhongMaterial({
              color: new THREE.Color(newObject.color),
              shininess: 30,
              transparent: false,
              opacity: 1.0
            });
            model = new THREE.Mesh(model, material);
            newObject.mesh = model;
          }
  
          // Apply material to all meshes unless it's a GLTF/GLB model
          if (!preserveMaterials) {
            model.traverse((child) => {
              if (child instanceof THREE.Mesh) {
                child.material = new THREE.MeshPhongMaterial({
                  color: new THREE.Color(newObject.color),
                  shininess: 30,
                  transparent: false,
                  opacity: 1.0
                });
                child.castShadow = true;
                child.receiveShadow = true;
              }
            });
          }
  
          // AUTO-CENTER AND SCALE THE MODEL
          // Create a bounding box for the model
          const boundingBox = new THREE.Box3().setFromObject(model);
          const size = new THREE.Vector3();
          boundingBox.getSize(size);
  
          // Calculate the center of the object
          const center = new THREE.Vector3();
          boundingBox.getCenter(center);
  
          // Move object center to origin
          model.position.sub(center);
  
          // Calculate scale to make the object a reasonable size (target size in meters)
          const targetSize = 2.0; // Target size of the largest dimension in meters
          const maxDimension = Math.max(size.x, size.y, size.z);
          const scale = targetSize / maxDimension;
  
        // Apply scale
          model.scale.set(scale, scale, scale);
          newObject.scale = scale;
  
          // Place object on the ground (y=0)
          // First recalculate bounding box after scaling
          const newBoundingBox = new THREE.Box3().setFromObject(model);
          const newSize = new THREE.Vector3();
          newBoundingBox.getSize(newSize);
  
          // Position the bottom of the object at y=0 (ground level)
          const bottomY = newBoundingBox.min.y;
          model.position.y -= bottomY;
          newObject.position = {
            x: model.position.x,
            y: model.position.y,
            z: model.position.z
          };
  
          // Store the mesh
          this.meshes[objKey] = model;
  
          // Add to customObjects array
          this.customObjects.push(newObject);
  
          // Add to scene
          this.scene.add(model);
  
          // Render the scene
          this.renderer.render(this.scene, this.camera);
  
          // Clean up
          URL.revokeObjectURL(fileURL);
        };
  
        // Error handler
        const handleError = (error) => {
          console.error(`Error loading ${fileExtension.toUpperCase()} file:`, error);
          alert(`Error loading ${fileExtension.toUpperCase()} file: ${error.message}`);
          URL.revokeObjectURL(fileURL);
        };
  
        // Progress handler
        const handleProgress = (xhr) => {
          console.log((xhr.loaded / xhr.total * 100) + '% loaded');
        };
  
        // Choose loader based on file extension
        switch (fileExtension) {
          case 'obj':
            objLoader.load(fileURL,
              model => processModel(model, 'obj'),
              handleProgress,
              handleError
            );
            break;
  
          case 'gltf':
          case 'glb':
            gltfLoader.load(fileURL,
              gltf => processModel(gltf.scene, 'gltf'),
              handleProgress,
              handleError
            );
            break;
  
          case 'fbx':
            fbxLoader.load(fileURL,
              model => processModel(model, 'fbx'),
              handleProgress,
              handleError
            );
            break;
  
          case 'stl':
            stlLoader.load(fileURL,
              geometry => processModel(geometry, 'stl'),
              handleProgress,
              handleError
            );
            break;
  
          case 'dae':
            colladaLoader.load(fileURL,
              collada => processModel(collada.scene, 'dae'),
              handleProgress,
              handleError
            );
            break;
  
          default:
            alert('Unsupported file format');
            URL.revokeObjectURL(fileURL);
            break;
        }
  
        // Reset the input value
        event.target.value = '';
      }
    },
    updateObjectColor(id, colorHex) {
      const obj = this.customObjects.find(o => o.id === id);
      if (!obj) return;
  
      // Update the object's color property
      obj.color = colorHex;
  
      // Update the mesh material
      const mesh = this.meshes[id];
          if (mesh) {
            mesh.traverse((child) => {
              if (child instanceof THREE.Mesh) {
            child.material.color = new THREE.Color(colorHex);
                child.material.needsUpdate = true;
              }
            });
          }
  
      // Render the scene
          this.renderer.render(this.scene, this.camera);
    },
    updateObjectOpacity(id, value) {
      const obj = this.customObjects.find(o => o.id === id);
      if (!obj) return;
  
      // Update the object's opacity property
      obj.opacity = value;
  
      // Update the mesh material
      const mesh = this.meshes[id];
      if (mesh) {
        mesh.traverse((child) => {
              if (child instanceof THREE.Mesh) {
            child.material.opacity = value;
            child.material.transparent = value < 1;
            child.material.needsUpdate = true;
              }
            });
          }
  
      // Render the scene
      this.renderer.render(this.scene, this.camera);
    },
    updateObjectPosition(id, axis, value) {
      const obj = this.customObjects.find(o => o.id === id);
      if (!obj || !obj.mesh) return;
  
      obj.position[axis] = Number(value);
      obj.mesh.position[axis] = Number(value);
  
      this.renderer.render(this.scene, this.camera);
    },
    debouncedUpdateObjectPosition(id, axis, value) {
      // Clear any existing timer for this combination
      const timerKey = `${id}_position_${axis}`;
      if (this.objectUpdateTimers[timerKey]) {
        clearTimeout(this.objectUpdateTimers[timerKey]);
      }
  
      // Set a new timer to update after 150ms of no changes
      this.objectUpdateTimers[timerKey] = setTimeout(() => {
        this.updateObjectPosition(id, axis, value);
        delete this.objectUpdateTimers[timerKey];
      }, 150);
    },
    debouncedUpdateObjectRotation(id, axis, value) {
      // Clear any existing timer for this combination
      const timerKey = `${id}_rotation_${axis}`;
      if (this.objectUpdateTimers[timerKey]) {
        clearTimeout(this.objectUpdateTimers[timerKey]);
      }
  
      // Set a new timer to update after 150ms of no changes
      this.objectUpdateTimers[timerKey] = setTimeout(() => {
        this.updateObjectRotation(id, axis, value);
        delete this.objectUpdateTimers[timerKey];
      }, 150);
    },
    debouncedUpdateObjectScale(id, value) {
      // Clear any existing timer for this combination
      const timerKey = `${id}_scale`;
      if (this.objectUpdateTimers[timerKey]) {
        clearTimeout(this.objectUpdateTimers[timerKey]);
      }
  
      // Set a new timer to update after 150ms of no changes
      this.objectUpdateTimers[timerKey] = setTimeout(() => {
        this.updateObjectScale(id, value);
        delete this.objectUpdateTimers[timerKey];
      }, 150);
    },
    updateObjectScale(id, value) {
      const obj = this.customObjects.find(o => o.id === id);
      if (!obj || !obj.mesh) return;
  
      const scale = Number(value);
      obj.scale = scale;
      obj.mesh.scale.set(scale, scale, scale);
  
      this.renderer.render(this.scene, this.camera);
    },
    updateObjectRotation(id, axis, value) {
      const obj = this.customObjects.find(o => o.id === id);
      if (!obj || !obj.mesh) return;
  
      if (!obj.rotation) {
        obj.rotation = { x: 0, y: 0, z: 0 };
      }
  
      obj.rotation[axis] = Number(value);
      obj.mesh.rotation[axis] = THREE.Math.degToRad(Number(value));
  
          this.renderer.render(this.scene, this.camera);
    },
    centerCameraOnObject(id) {
      if (!this.scene || !this.camera || !this.controls) return;
  
      const mesh = this.meshes[id];
      if (!mesh) return;
  
      // Calculate bounding box
      const boundingBox = new THREE.Box3().setFromObject(mesh);
      const center = new THREE.Vector3();
      boundingBox.getCenter(center);
  
      // Calculate optimal distance based on bounding box size
      const size = new THREE.Vector3();
      boundingBox.getSize(size);
      const maxDim = Math.max(size.x, size.y, size.z);
      const fov = this.camera.fov * (Math.PI / 180);
      const distance = Math.abs(maxDim / Math.sin(fov / 2)) * 1.5; // 1.5 for some padding
  
      // Set camera position
      const direction = new THREE.Vector3(1, 1, 1).normalize();
      const position = center.clone().add(direction.multiplyScalar(distance));
  
      // Update camera and controls
      this.camera.position.copy(position);
      this.controls.target.copy(center);
      this.controls.update();
  
      // Render the scene
          this.renderer.render(this.scene, this.camera);
    },
  
  },
}
