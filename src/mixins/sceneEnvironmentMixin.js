import * as THREE from 'three'

export default {
  methods: {
    updateBackgroundColor(color) {
      console.log(`[updateBackgroundColor] Setting background color to ${color}`);
      this.backgroundColor = color;
  
      if (this.scene) {
        this.scene.background = new THREE.Color(color);
        if (this.renderer) {
          this.renderer.setClearColor(new THREE.Color(color));
          this.renderer.render(this.scene, this.camera);
        }
      }
  
      this.saveSettings(); // Explicitly save
    },
    updateGroundColor(color) {
        this.groundColor = color;
        if (this.groundMesh && this.groundMesh.material) {
            const isTransparent = this.groundOpacity < 1.0;
            // If not using texture, just set the color
            if (!this.useGroundTexture) {
                this.groundMesh.material.color = new THREE.Color(color);
                this.groundMesh.material.opacity = this.groundOpacity;
                this.groundMesh.material.transparent = isTransparent;
                this.groundMesh.material.depthWrite = !isTransparent;
            } else {
                // If using texture, create a new material with both texture and color
                const oldMaterial = this.groundMesh.material;
                const newMaterial = new THREE.MeshPhongMaterial({
                    map: this.groundTexture,
                    side: THREE.DoubleSide,
                    color: new THREE.Color(color),
                    opacity: this.groundOpacity,
                    transparent: isTransparent,
                    depthWrite: !isTransparent
                });

                this.groundMesh.material = newMaterial;

                // Dispose of old material
                if (oldMaterial) oldMaterial.dispose();
            }

            this.renderer.render(this.scene, this.camera);
        }
        this.saveSettings(); // Explicitly save
    },
    updateGroundOpacity(opacity) {
        this.groundOpacity = opacity;
        if (this.groundMesh && this.groundMesh.material) {
            // Update the material's opacity and transparency
            const isTransparent = opacity < 1.0;
            this.groundMesh.material.opacity = opacity;
            this.groundMesh.material.transparent = isTransparent;
            this.groundMesh.material.depthWrite = !isTransparent; // Disable depth write for transparent ground to fix view-angle issues

            this.renderer.render(this.scene, this.camera);
        }
        this.saveSettings(); // Explicitly save
    },

    updateGroundPosition() {
        if (this.groundMesh) {
            this.groundMesh.position.y = this.groundPositionY;
            if (this.renderer && this.scene && this.camera) {
                this.renderer.render(this.scene, this.camera);
            }
        }
        this.saveSettings();
    },
    updateGroundSize() {
        if (!this.groundMesh) return;
        const oldGeo = this.groundMesh.geometry;
        this.groundMesh.geometry = new THREE.PlaneGeometry(this.groundSize, this.groundSize);
        if (oldGeo) oldGeo.dispose();
        const checkerRepeats = Math.max(1, Math.round(this.groundSize * 0.5));
        if (this.groundTexture) this.groundTexture.repeat.set(checkerRepeats, checkerRepeats);
        const gridRep = Math.max(1, Math.round(this.groundSize / 20));
        if (this.gridTexture) this.gridTexture.repeat.set(gridRep, gridRep);
        if (this.renderer && this.scene && this.camera) {
            this.renderer.render(this.scene, this.camera);
        }
        this.saveSettings();
    },
    toggleGroundTexture() {
        this.useGroundTexture = !this.useGroundTexture;

        if (this.groundMesh) {
            const oldMaterial = this.groundMesh.material;
            const isTransparent = this.groundOpacity < 1.0;

            if (this.useGroundTexture) {
                // Use textured material with either checkerboard or grid
                const textureToUse = this.useCheckerboard ? this.groundTexture : this.gridTexture;
                this.groundMesh.material = new THREE.MeshPhongMaterial({
                    map: textureToUse,
                    side: THREE.DoubleSide,
                    color: new THREE.Color(this.groundColor),
                    opacity: this.groundOpacity,
                    transparent: isTransparent,
                    depthWrite: !isTransparent
                });
            } else {
                // Use plain colored material
                this.groundMesh.material = new THREE.MeshPhongMaterial({
                    color: new THREE.Color(this.groundColor),
                    side: THREE.DoubleSide,
                    opacity: this.groundOpacity,
                    transparent: isTransparent,
                    depthWrite: !isTransparent
                });
            }

            // Dispose of old material
            if (oldMaterial) oldMaterial.dispose();

            this.renderer.render(this.scene, this.camera);
        }
        this.saveSettings(); // Explicitly save
    },
    toggleCheckerboard() {
        this.useCheckerboard = !this.useCheckerboard;
  
        if (this.groundMesh && this.useGroundTexture) {
            const oldMaterial = this.groundMesh.material;
  
            // Load the appropriate texture
            if (!this.useCheckerboard && !this.gridTexture) {
                // Create grid texture if it doesn't exist
                const canvas = document.createElement('canvas');
                const context = canvas.getContext('2d');
                canvas.width = 512;
                canvas.height = 512;
  
                // Fill with background color
                context.fillStyle = '#ffffff';
                context.fillRect(0, 0, canvas.width, canvas.height);
  
                // Draw grid lines
                context.strokeStyle = '#000000';
                context.lineWidth = 1;
  
  
                const gridSize = 32; // Size of grid cells
  
                // Draw vertical lines
                for (let x = 0; x <= canvas.width; x += gridSize) {
                    context.beginPath();
                    context.moveTo(x, 0);
                    context.lineTo(x, canvas.height);
                    context.stroke();
                }
  
                // Draw horizontal lines
                for (let y = 0; y <= canvas.height; y += gridSize) {
                    context.beginPath();
                    context.moveTo(0, y);
                    context.lineTo(canvas.width, y);
                    context.stroke();
                }
  
                // Create texture from canvas
                this.gridTexture = new THREE.CanvasTexture(canvas);
                this.gridTexture.wrapS = THREE.RepeatWrapping;
                this.gridTexture.wrapT = THREE.RepeatWrapping;
                const gridRep = Math.max(1, Math.round(this.groundSize / 20));
                this.gridTexture.repeat.set(gridRep, gridRep);
            }
  
            // Create new material with the appropriate texture
            const isTransparent = this.groundOpacity < 1.0;
            const newMaterial = new THREE.MeshPhongMaterial({
                map: this.useCheckerboard ? this.groundTexture : this.gridTexture,
                side: THREE.DoubleSide,
                color: new THREE.Color(this.groundColor),
                opacity: this.groundOpacity,
                transparent: isTransparent,
                depthWrite: !isTransparent
            });

            this.groundMesh.material = newMaterial;

            // Dispose of old material
            if (oldMaterial) oldMaterial.dispose();
  
            this.renderer.render(this.scene, this.camera);
        }
        this.saveSettings(); // Explicitly save
    },
    toggleGroundVisibility() {
        // We need to update the data property first for the watcher/save to work
        this.showGround = !this.showGround;
  
        if (this.groundMesh) {
            this.groundMesh.visible = this.showGround;
            this.renderer.render(this.scene, this.camera);
        }
        // Watcher should handle saving now that this.showGround is updated
        this.saveSettings(); // Let watcher handle this one as example
    },
    removeAllLights() {
        // Remove hemisphere light
        if (this.lights.hemisphere) {
            this.scene.remove(this.lights.hemisphere);
            this.lights.hemisphere = null;
        }
        // Remove directional lights
        if (this.lights.directionals && this.lights.directionals.length > 0) {
            this.lights.directionals.forEach(light => {
                if (light.target) {
                    this.scene.remove(light.target);
                }
                this.scene.remove(light);
            });
            this.lights.directionals = [];
        }
        // Remove spotlight
        if (this.lights.spotlight) {
            this.scene.remove(this.lights.spotlight);
            this.lights.spotlight = null;
        }
        // Remove ambient light
        if (this.lights.ambient) {
            this.scene.remove(this.lights.ambient);
            this.lights.ambient = null;
        }
    },
    setupNonShadowLights() {
        // Current light setup (shadows OFF)
        const skyColor = 0xB1E1FF;
        const groundColor = 0xB97A20;
        const hemisphereIntensity = 0.8;
        const hemisphereLight = new THREE.HemisphereLight(skyColor, groundColor, hemisphereIntensity);
        this.scene.add(hemisphereLight);
        this.lights.hemisphere = hemisphereLight;
        this.lights.hemisphereOriginalIntensity = hemisphereIntensity;

        // Main directional light with softer intensity
        const lightIntensity = 0.5;
        const lightColor = 0xFFFFFF;
        const directionalLight = new THREE.DirectionalLight(lightColor, lightIntensity);
        directionalLight.position.set(-10, 10, -10);
        directionalLight.target.position.set(0, 0, 0);
        this.scene.add(directionalLight);
        this.scene.add(directionalLight.target);
        this.lights.directionals = [directionalLight];
        this.lights.directionalOriginalIntensity = lightIntensity;

        // Add spotlight to create the gradient lighting effect around subjects
        const spotLightIntensity = 1;
        const spotLight = new THREE.SpotLight(0xffffff, spotLightIntensity);
        spotLight.position.set(0, 15, 0);
        spotLight.angle = Math.PI / 4;
        spotLight.penumbra = 0.9;
        spotLight.decay = 2.0;
        spotLight.distance = 30;
        spotLight.castShadow = true;
        spotLight.shadow.mapSize.width = 1024;
        spotLight.shadow.mapSize.height = 1024;
        spotLight.shadow.bias = -0.0001;
        this.scene.add(spotLight);
        this.lights.spotlight = spotLight;
        this.lights.spotlightOriginalIntensity = spotLightIntensity;

        // Create an ambient light with higher intensity for better marker visibility
        const ambientIntensity = 0.6;
        const ambientLight = new THREE.AmbientLight(0x404040, ambientIntensity);
        this.scene.add(ambientLight);
        this.lights.ambient = ambientLight;
        this.lights.ambientOriginalIntensity = ambientIntensity;
    },
    setupShadowLights() {
        // New shadow-enabled light setup (shadows ON)
        // Add sun (HemisphereLight)
        const skyColor = 0xB1E1FF;  // light blue
        const groundColor = 0xB97A20;  // brownish orange
        const intensity = 0.5;
        const hemisphereLight = new THREE.HemisphereLight(skyColor, groundColor, intensity);
        this.scene.add(hemisphereLight);
        this.lights.hemisphere = hemisphereLight;
        this.lights.hemisphereOriginalIntensity = intensity;

        // Add directional light with shadow casting
        const color = 0xFFFFFF;
        const lightIntensity = 0.8;
        const directionalLight = new THREE.DirectionalLight(color, lightIntensity);
        directionalLight.position.set(2, 3, 1.5);
        directionalLight.target.position.set(0, 0, 0);
        directionalLight.castShadow = true;
        directionalLight.shadow.camera.left = -50;
        directionalLight.shadow.camera.right = 50;
        directionalLight.shadow.camera.top = 50;
        directionalLight.shadow.camera.bottom = -50;
        directionalLight.shadow.camera.near = 0.1;
        directionalLight.shadow.camera.far = 200;
        directionalLight.shadow.camera.zoom = 16;
        directionalLight.shadow.mapSize.width = 2048;
        directionalLight.shadow.mapSize.height = 2048;
        this.scene.add(directionalLight);
        this.scene.add(directionalLight.target);
        this.lights.directionals = [directionalLight];
        this.lights.directionalOriginalIntensity = lightIntensity;
    },
    toggleShadows() {
        this.enableShadows = !this.enableShadows;
        
        // Remove all existing lights
        this.removeAllLights();
        
        // Setup lights based on shadow state
        if (this.enableShadows) {
            this.setupShadowLights();
        } else {
            this.setupNonShadowLights();
        }
        
        if (this.renderer && this.scene && this.camera) {
            this.renderer.render(this.scene, this.camera);
        }
        
        this.saveSettings();
    },
    captureScreenshot() {
        if (!this.renderer) return;
  
        // Store original states
        const canvas = this.renderer.domElement;
        const baseWidth = canvas.clientWidth || this.$refs.mocap?.clientWidth || canvas.width;
        const baseHeight = canvas.clientHeight || this.$refs.mocap?.clientHeight || canvas.height;
        const originalBackground = this.scene.background;
        const originalGroundVisibility = this.groundMesh ? this.groundMesh.visible : false;
        const originalClearColor = this.renderer.getClearColor();
        const originalClearAlpha = this.renderer.getClearAlpha();
  
        // Set to high resolution for screenshot (4x)
        const scale = 4;
        const width = Math.max(1, Math.round(baseWidth * scale));
        const height = Math.max(1, Math.round(baseHeight * scale));
  
        // Helper to create an offscreen renderer
        const createOffscreenRenderer = (transparent = false) => {
            const renderer = new THREE.WebGLRenderer({
                antialias: true,
                alpha: transparent,
                preserveDrawingBuffer: true
            });
            renderer.setSize(width, height, false);
            renderer.setClearColor(transparent ? 0x000000 : originalClearColor, transparent ? 0 : originalClearAlpha);
            return renderer;
        };
  
        // Determine which captures to create based on user selection
        let captures = [];
        if (this.captureMode === 'both' || this.captureMode === 'normal') {
            captures.push({
                name: 'mocap-capture.png',
                background: originalBackground,
                showGround: originalGroundVisibility,
                transparent: false
            });
        }
        if (this.captureMode === 'both' || this.captureMode === 'transparent') {
            captures.push({
                name: 'mocap-capture-transparent.png',
                background: null,
                showGround: false,
                transparent: true
            });
        }
  
        // Render with a cloned camera so the live viewport/camera state remains untouched.
        const screenshotCamera = this.camera.clone();
        screenshotCamera.aspect = width / height;
        screenshotCamera.position.copy(this.camera.position);
        screenshotCamera.quaternion.copy(this.camera.quaternion);
        screenshotCamera.scale.copy(this.camera.scale);
        screenshotCamera.zoom = this.camera.zoom;
        screenshotCamera.near = this.camera.near;
        screenshotCamera.far = this.camera.far;
        screenshotCamera.fov = this.camera.fov;
        screenshotCamera.updateProjectionMatrix();
        screenshotCamera.updateMatrixWorld(true);

        this.scene.updateMatrixWorld(true);
  
        // Create download links for the selected version(s)
        captures.forEach(capture => {
            // Set background (null for transparent)
            this.scene.background = capture.background;
            // Set ground visibility
            if (this.groundMesh) {
                this.groundMesh.visible = capture.showGround;
            }
            // Use offscreen renderer for all captures
            const offscreenRenderer = createOffscreenRenderer(capture.transparent);
            offscreenRenderer.render(this.scene, screenshotCamera);
            try {
                const dataURL = offscreenRenderer.domElement.toDataURL('image/png');
                // Create and trigger download
                const link = document.createElement('a');
                link.href = dataURL;
                link.download = capture.name;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
            } catch (e) {
                alert('Screenshot failed: ' + e.message);
            }
            offscreenRenderer.dispose();
        });
  
        // Restore original settings
        this.scene.background = originalBackground;
        if (this.groundMesh) {
            this.groundMesh.visible = originalGroundVisibility;
        }
        this.renderer.setClearColor(originalClearColor, originalClearAlpha);
        this.renderer.render(this.scene, this.camera);
  
        // Show a success message with appropriate text based on capture mode
        this.$nextTick(() => {
            let message = '';
            if (this.captureMode === 'both') {
                message = 'Images captured and downloaded!\nTwo versions saved: with background/ground and fully transparent.';
            } else if (this.captureMode === 'normal') {
                message = 'Image captured and downloaded with background/ground.';
            } else {
                message = 'Transparent image captured and downloaded.';
            }
            alert(message);
        });
        this.saveSettings(); // Save light intensity setting
    },
    loadGridTexture() {
        if (this.gridTexture) return; // Already loaded
  
        // Create grid texture if it doesn't exist
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        canvas.width = 512;
        canvas.height = 512;
  
        // Fill with background color (slightly off-white for better visibility)
        context.fillStyle = '#f0f0f0';
        context.fillRect(0, 0, canvas.width, canvas.height);
  
        // Draw grid lines
        context.strokeStyle = '#888888'; // Darker grey lines
        context.lineWidth = 1;
  
        const gridSize = 32; // Size of grid cells
  
        // Draw vertical lines
        for (let x = 0; x <= canvas.width; x += gridSize) {
            context.beginPath();
            context.moveTo(x + 0.5, 0); // Offset by 0.5 for sharper lines
            context.lineTo(x + 0.5, canvas.height);
            context.stroke();
        }
  
        // Draw horizontal lines
        for (let y = 0; y <= canvas.height; y += gridSize) {
            context.beginPath();
            context.moveTo(0, y + 0.5); // Offset by 0.5 for sharper lines
            context.lineTo(canvas.width, y + 0.5);
            context.stroke();
        }
  
        // Create texture from canvas
        this.gridTexture = new THREE.CanvasTexture(canvas);
        this.gridTexture.wrapS = THREE.RepeatWrapping;
        this.gridTexture.wrapT = THREE.RepeatWrapping;
        const gridRep = Math.max(1, Math.round(this.groundSize / 20));
        this.gridTexture.repeat.set(gridRep, gridRep);
    },
    // Add this new method
  },
}
