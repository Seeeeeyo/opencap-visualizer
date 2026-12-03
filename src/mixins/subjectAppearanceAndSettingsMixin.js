import * as THREE from 'three'

export default {
  methods: {
    async openEyeDropper(target, index = null) {
      if (!window.EyeDropper) {
        alert('Your browser does not support the EyeDropper API.');
        return;
      }
  
      // Close any open dialogs before using eyedropper
      this.closeActiveMenus();
  
      const eyeDropper = new window.EyeDropper();
      try {
        // Ensure drag state doesn't interfere with eyedropper
        this.isDragging = false;
  
        const result = await eyeDropper.open();
        const selectedColorHex = result.sRGBHex;
        console.log(`Eyedropper selected: ${selectedColorHex} for target: ${target}, index: ${index}`);
  
        if (target === 'backgroundColor') {
          this.backgroundColor = selectedColorHex;
          this.updateBackgroundColor(selectedColorHex);
        } else if (target === 'groundColor') {
          this.groundColor = selectedColorHex;
          this.updateGroundColor(selectedColorHex);
        } else if (target === 'subject' && index !== null) {
          this.updateSubjectColor(index, selectedColorHex);
        } else if (target === 'marker' && index !== null) {
          this.updateMarkerColor(selectedColorHex, index);
        } else if (target === 'object' && index !== null) {
           // This part handles object colors if needed, based on the previous apply attempt
          const obj = this.customObjects.find(o => o.id === index);
          if (obj) {
              this.$set(obj, 'color', selectedColorHex);
              this.updateObjectColor(index, selectedColorHex);
          }
        } else if (target === 'force' && index !== null) {
          this.updateForceColor(selectedColorHex, index);
        }
        this.saveSettings(); // Save settings after color change
  
        // Force the next tick to ensure Vue updates DOM
        this.$nextTick(() => {
          // Make sure no lingering v-menu or dialogs stay open
          this.closeActiveMenus();
        });
  
      } catch (e) {
        console.log('EyeDropper cancelled or failed:', e);
        // Handle cancellation or error (e.g., user pressed Esc)
        this.closeActiveMenus();
      }
    },
  
    // Helper method to ensure all menus are closed
    closeActiveMenus() {
      // Make sure all dialog values are explicitly set to false
      this.showRecordingSettings = false;
      this.showCaptureSettings = false;
      this.showTimelapseSettings = false;
      this.showTimelapseManager = false;
      this.showMarkerDialog = false;
      this.showLoadObjectDialog = false;
      this.showCustomObjectsManager = false;
      this.showImportDialog = false;
  
      // Force a repaint to ensure menus are fully closed
      this.$forceUpdate();
    },
  
    // Safe methods to open settings dialogs that prevent event propagation
    openRecordingSettings(event) {
      if (event) {
        event.stopPropagation();
        event.preventDefault();
      }
      // Reset all other dialog states
      this.closeActiveMenus();
      // Set just this dialog to true
      this.$nextTick(() => {
        this.showRecordingSettings = true;
      });
    },
  
    openCaptureSettings(event) {
      if (event) {
        event.stopPropagation();
        event.preventDefault();
      }
      // Reset all other dialog states
      this.closeActiveMenus();
      // Set just this dialog to true
      this.$nextTick(() => {
        this.showCaptureSettings = true;
      });
    },
  
    openTimelapseSettings(event) {
      if (event) {
        event.stopPropagation();
        event.preventDefault();
      }
      // Reset all other dialog states
      this.closeActiveMenus();
      // Set just this dialog to true
      this.$nextTick(() => {
        this.showTimelapseSettings = true;
      });
    },
  
    // Helper function to safely format colors whether they're THREE.Color objects or hex strings
    formatColor(color) {
      if (!color) return '#CCCCCC'; // Default fallback color
  
      // If it's a THREE.Color with getHexString method
      if (color && typeof color.getHexString === 'function') {
        return '#' + color.getHexString();
      }
  
      // If it's already a hex string
      if (typeof color === 'string') {
        if (color.startsWith('#')) {
          return color;
        } else {
          return '#' + color;
        }
      }
  
      // If it has r,g,b properties (like a THREE.Color but without methods)
      if (color.r !== undefined && color.g !== undefined && color.b !== undefined) {
        const r = Math.round(color.r * 255).toString(16).padStart(2, '0');
        const g = Math.round(color.g * 255).toString(16).padStart(2, '0');
        const b = Math.round(color.b * 255).toString(16).padStart(2, '0');
        return `#${r}${g}${b}`;
      }
  
      // Final fallback
      return '#CCCCCC';
    },
  
    // Global click handler for debugging UI issues
    handleGlobalClick(event) {
      // Check if clicking on a settings button
      if (event.target && event.target.closest &&
          (event.target.closest('.settings-text-btn') ||
           event.target.classList && event.target.classList.contains('settings-text-btn'))) {
        console.log('Settings button clicked:', event.target);
        // Let the specific button handler take over
        return;
      }
  
      // Log when dialogs should be closing due to outside clicks
      const isRecordingDialogOpen = document.querySelector('.recording-settings-dialog');
      const isCaptureDialogOpen = document.querySelector('.capture-settings-dialog');
  
      if (isRecordingDialogOpen || isCaptureDialogOpen) {
        // Don't do anything, let Vuetify handle dialog clicks
        console.log('Click while dialog is open - target:', event.target);
      }
    },
  
    // Initialize display colors for v-color-picker
    initializeDisplayColors() {
      // Convert THREE.Color objects to hex strings for v-color-picker
      this.displayColors = this.colors.map(color => {
        if (color && typeof color.getHexString === 'function') {
          return '#' + color.getHexString();
        } else if (typeof color === 'string') {
          return color;
        }
        return '#FFFFFF'; // Default fallback
      });
  
      // Log for debugging
      console.log('Initialized displayColors:', this.displayColors);
    },
    updateSubjectColor(index, colorValue) {
        // Extract hex value based on the input format
        let colorHex;
  
        if (typeof colorValue === 'string') {
            // Direct hex string passed
            colorHex = colorValue;
        } else if (colorValue && colorValue.hex) {
            // Object with hex property (from v-color-picker @input)
            colorHex = colorValue.hex;
        } else if (colorValue && colorValue.rgba) {
            // Object with rgba values
            const { r, g, b } = colorValue.rgba;
            // Convert RGB to hex
            colorHex = '#' +
                Math.round(r).toString(16).padStart(2, '0') +
                Math.round(g).toString(16).padStart(2, '0') +
                Math.round(b).toString(16).padStart(2, '0');
        } else {
            console.error('Invalid color format received:', colorValue);
            return;
        }
  
        // Ensure colorHex is a valid hex string (e.g., #RRGGBB)
        if (!/^#[0-9A-F]{6}$/i.test(colorHex)) {
            console.error(`Invalid hex color received in updateSubjectColor: ${colorHex}`);
            return;
        }
  
        // Ensure arrays are properly sized before updating
        this.ensureColorArraysSync();
  
        // Update all color arrays
        const threejsColor = new THREE.Color(colorHex);
  
        // Convert hex to RGB (0-255) for RGB sliders
        const hex = colorHex.substring(1); // Remove #
        const r = parseInt(hex.substring(0, 2), 16);
        const g = parseInt(hex.substring(2, 4), 16);
        const b = parseInt(hex.substring(4, 6), 16);
  
        // Update all arrays simultaneously
        this.$set(this.colors, index, threejsColor);
        this.$set(this.displayColors, index, colorHex);
        this.$set(this.rgbValues, index, { r, g, b });
        // Keep existing alpha value if it exists
        if (this.alphaValues[index] === undefined) {
            this.$set(this.alphaValues, index, 1.0);
        }
  
        // Update the actual mesh colors in the scene
        Object.keys(this.meshes).forEach(key => {
            if (key.startsWith(`anim${index}_`)) {
                const mesh = this.meshes[key];
                mesh.traverse((child) => {
                    if (child instanceof THREE.Mesh) {
                        // Preserve transparency, only change color
                        child.material.color.copy(threejsColor);
                        child.material.needsUpdate = true;
                    }
                });
            }
        });
  
        // Update text sprite color
        this.updateTextSpriteColor(index, colorHex);
  
        // Render scene
        if (this.renderer) {
            this.renderer.render(this.scene, this.camera);
        }
  
        // Save settings
        this.saveSettings();
    },
    // Helper to ensure all color-related arrays are synchronized
    ensureColorArraysSync() {
        const targetLength = this.animations.length;
  
        // Ensure all arrays have the correct length
        while (this.colors.length < targetLength) {
            this.colors.push(new THREE.Color('#FFFFFF'));
        }
        while (this.displayColors.length < targetLength) {
            this.displayColors.push('#FFFFFF');
        }
        while (this.alphaValues.length < targetLength) {
            this.alphaValues.push(1.0);
        }
        while (this.rgbValues.length < targetLength) {
            this.rgbValues.push({ r: 255, g: 255, b: 255 });
        }
  
        // Trim arrays if they're too long
        if (this.colors.length > targetLength) {
            this.colors.splice(targetLength);
        }
        if (this.displayColors.length > targetLength) {
            this.displayColors.splice(targetLength);
        }
        if (this.alphaValues.length > targetLength) {
            this.alphaValues.splice(targetLength);
        }
        if (this.rgbValues.length > targetLength) {
            this.rgbValues.splice(targetLength);
        }
    },
    // Helper to initialize color arrays for a new subject
    initializeSubjectColors(index, color = null) {
        const defaultColor = color || this.getDefaultColor(index);
        const threejsColor = new THREE.Color(defaultColor);
  
        // Convert THREE.Color to RGB values (0-255)
        const r = Math.round(threejsColor.r * 255);
        const g = Math.round(threejsColor.g * 255);
        const b = Math.round(threejsColor.b * 255);
  
        // Ensure arrays are long enough
        while (this.colors.length <= index) {
            this.colors.push(new THREE.Color('#FFFFFF'));
        }
        while (this.displayColors.length <= index) {
            this.displayColors.push('#FFFFFF');
        }
        while (this.alphaValues.length <= index) {
            this.alphaValues.push(1.0);
        }
        while (this.rgbValues.length <= index) {
            this.rgbValues.push({ r: 255, g: 255, b: 255 });
        }
  
        // Set the specific values for this index
        this.$set(this.colors, index, threejsColor);
        this.$set(this.displayColors, index, defaultColor);
        this.$set(this.alphaValues, index, 1.0);
        this.$set(this.rgbValues, index, { r, g, b });
    },
    // Helper to get a default color for a subject index
    getDefaultColor(index) {
        const defaultColors = [
            '#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4', '#FFEAA7',
            '#DDA0DD', '#FFB84D', '#FF7675', '#74B9FF', '#00B894'
        ];
        return defaultColors[index % defaultColors.length];
    },
    // Helper to update text sprite color separately
    updateTextSpriteColor(index, colorHex) {
        const sprite = this.textSprites[`text_${index}`];
        if (sprite && this.animations[index]) {
            const canvas = document.createElement('canvas');
            const context = canvas.getContext('2d');
            canvas.width = 256;
            canvas.height = 64;
  
            context.font = 'bold 40px Arial';
            context.textAlign = 'center';
            context.fillStyle = colorHex;
            context.fillText(this.animations[index].trialName, canvas.width/2, canvas.height/2);
  
            const texture = new THREE.CanvasTexture(canvas);
            // Properly dispose of old texture to prevent memory leaks
            if (sprite.material.map) sprite.material.map.dispose();
            sprite.material.map = texture;
            sprite.material.needsUpdate = true;
        }
    },
    // Helper to update text sprite content (name changes)
    updateTextSprite(index) {
        if (this.animations[index] && this.colors[index]) {
            this.updateTextSpriteColor(index, this.formatColor(this.colors[index]));
  
            // Render the scene with updated text
            if (this.renderer) {
                this.renderer.render(this.scene, this.camera);
            }
        }
    },
    deleteSubject(index) {
        // Remove meshes for this animation
        Object.keys(this.meshes).forEach(key => {
            if (key.startsWith(`anim${index}_`)) {
                const mesh = this.meshes[key];
                if (mesh) {
                    // Remove from scene
                    this.scene.remove(mesh);
                    // Dispose of geometries and materials
                    mesh.traverse((child) => {
                        if (child instanceof THREE.Mesh) {
                            if (child.geometry) child.geometry.dispose();
                            if (child.material) {
                                if (Array.isArray(child.material)) {
                                    child.material.forEach(material => material.dispose());
                                } else {
                                    child.material.dispose();
                                }
                            }
                        }
                    });
                }
                delete this.meshes[key];
            }
        });
  
        // Remove text sprite
        const sprite = this.textSprites[`text_${index}`];
        if (sprite) {
            this.scene.remove(sprite);
            if (sprite.material.map) sprite.material.map.dispose();
            sprite.material.dispose();
            delete this.textSprites[`text_${index}`];
        }
  
        // Remove any timelapse meshes associated with this animation
        if (this.timelapseGroups && this.timelapseGroups[index]) {
            this.deleteTimelapseGroup(index);
        }
  
        // Remove from all arrays simultaneously to maintain sync
        this.animations.splice(index, 1);
        this.colors.splice(index, 1);
        this.displayColors.splice(index, 1);
        this.alphaValues.splice(index, 1);
        this.rgbValues.splice(index, 1);
  
        // Update timelapse indices for remaining animations
        if (this.timelapseGroups) {
            const newTimelapseGroups = {};
            Object.keys(this.timelapseGroups).forEach(key => {
                const animIndex = parseInt(key);
                if (animIndex > index) {
                    // Move the group to one index lower
                    newTimelapseGroups[animIndex - 1] = this.timelapseGroups[animIndex];
                } else if (animIndex < index) {
                    // Keep as is
                    newTimelapseGroups[animIndex] = this.timelapseGroups[animIndex];
                }
                // If animIndex === index, we skip it (it's the one being deleted)
            });
            this.timelapseGroups = newTimelapseGroups;
  
            // Update indices in timelapseMeshes
            Object.keys(this.timelapseMeshes).forEach(key => {
                const mesh = this.timelapseMeshes[key];
                if (mesh.animIndex > index) {
                    mesh.animIndex = mesh.animIndex - 1;
                }
            });
        }

        // Clear force arrows for the deleted animation
        if (this.forcesDatasets[index]) {
            this.clearForceArrowsForAnimation(index);
        }

        // Reindex force datasets
        const oldForcesDatasets = { ...this.forcesDatasets };
        this.forcesDatasets = {};
        Object.keys(oldForcesDatasets).forEach(key => {
            const oldIndex = parseInt(key);
            if (oldIndex === index) {
                // Already cleared by clearForceArrowsForAnimation
                return;
            }
            // Calculate new index (same logic as timelapse)
            let newIndex = oldIndex;
            if (oldIndex > index) {
                newIndex = oldIndex - 1;
            }
            if (newIndex >= 0 && newIndex < this.animations.length) {
                this.forcesDatasets[newIndex] = oldForcesDatasets[oldIndex];
                // Update associatedAnimationIndex in the dataset
                if (this.forcesDatasets[newIndex]) {
                    this.forcesDatasets[newIndex].associatedAnimationIndex = newIndex;
                }
            }
        });

        // Reindex force arrows
        this.forceArrows.forEach(arrowGroup => {
            if (arrowGroup.userData && typeof arrowGroup.userData.animationIndex !== 'undefined') {
                const oldIndex = arrowGroup.userData.animationIndex;
                if (oldIndex === index) {
                    // This arrow belongs to deleted animation - should have been cleared
                    return;
                }
                // Update animation index
                if (oldIndex > index) {
                    arrowGroup.userData.animationIndex = oldIndex - 1;
                }
            }
        });

        // Reindex forcesVisible
        const oldForcesVisible = { ...this.forcesVisible };
        this.forcesVisible = {};
        Object.keys(oldForcesVisible).forEach(key => {
            const oldIndex = parseInt(key);
            if (oldIndex === index) return; // Skip deleted animation
            let newIndex = oldIndex;
            if (oldIndex > index) {
                newIndex = oldIndex - 1;
            }
            if (newIndex >= 0 && newIndex < this.animations.length) {
                this.$set(this.forcesVisible, String(newIndex), oldForcesVisible[key]);
            }
        });

        // Reindex forceColors and forceDisplayColors
        if (this.forceColors && typeof this.forceColors === 'object' && !Array.isArray(this.forceColors)) {
            const oldForceColors = { ...this.forceColors };
            this.forceColors = {};
            Object.keys(oldForceColors).forEach(key => {
                const oldIndex = parseInt(key);
                if (oldIndex === index) return;
                let newIndex = oldIndex;
                if (oldIndex > index) {
                    newIndex = oldIndex - 1;
                }
                if (newIndex >= 0 && newIndex < this.animations.length) {
                    this.$set(this.forceColors, newIndex, oldForceColors[oldIndex]);
                }
            });
        }
        // Same for forceDisplayColors if it exists
        if (this.forceDisplayColors && typeof this.forceDisplayColors === 'object' && !Array.isArray(this.forceDisplayColors)) {
            const oldForceDisplayColors = { ...this.forceDisplayColors };
            this.forceDisplayColors = {};
            Object.keys(oldForceDisplayColors).forEach(key => {
                const oldIndex = parseInt(key);
                if (oldIndex === index) return;
                let newIndex = oldIndex;
                if (oldIndex > index) {
                    newIndex = oldIndex - 1;
                }
                if (newIndex >= 0 && newIndex < this.animations.length) {
                    this.$set(this.forceDisplayColors, newIndex, oldForceDisplayColors[oldIndex]);
                }
            });
        }

        // Reindex markersDatasets
        const oldMarkersDatasets = { ...this.markersDatasets };
        this.markersDatasets = {};
        Object.keys(oldMarkersDatasets).forEach(key => {
            const oldIndex = parseInt(key);
            if (oldIndex === index) return; // Delete markers for removed animation
            let newIndex = oldIndex;
            if (oldIndex > index) {
                newIndex = oldIndex - 1;
            }
            if (newIndex >= 0 && newIndex < this.animations.length) {
                this.markersDatasets[newIndex] = oldMarkersDatasets[oldIndex];
            }
        });

        // Reindex markersVisible
        const oldMarkersVisible = { ...this.markersVisible };
        this.markersVisible = {};
        Object.keys(oldMarkersVisible).forEach(key => {
            const oldIndex = parseInt(key);
            if (oldIndex === index) return;
            let newIndex = oldIndex;
            if (oldIndex > index) {
                newIndex = oldIndex - 1;
            }
            if (newIndex >= 0 && newIndex < this.animations.length) {
                this.$set(this.markersVisible, String(newIndex), oldMarkersVisible[key]);
            }
        });

        // Reindex marker spheres
        if (this.markerSpheres && Array.isArray(this.markerSpheres)) {
            this.markerSpheres.forEach(sphere => {
                if (sphere.userData && typeof sphere.userData.animationIndex !== 'undefined') {
                    const oldIndex = sphere.userData.animationIndex;
                    if (oldIndex === index) {
                        // Remove marker spheres for deleted animation
                        if (this.scene && this.scene.children.includes(sphere)) {
                            this.scene.remove(sphere);
                        }
                        if (sphere.geometry) sphere.geometry.dispose();
                        if (sphere.material) {
                            if (Array.isArray(sphere.material)) {
                                sphere.material.forEach(mat => mat.dispose && mat.dispose());
                            } else if (sphere.material.dispose) {
                                sphere.material.dispose();
                            }
                        }
                    } else if (oldIndex > index) {
                        // Update animation index
                        sphere.userData.animationIndex = oldIndex - 1;
                    }
                }
            });
            // Remove marker spheres for deleted animation from array
            this.markerSpheres = this.markerSpheres.filter(sphere => {
                if (sphere.userData && sphere.userData.animationIndex === index) {
                    return false; // Remove spheres for deleted animation
                }
                return true;
            });
        }

        // Update selectedAnimationForForces if it references the deleted animation
        if (this.selectedAnimationForForces === index) {
            // Find the first available animation with forces, or default to 0
            const availableIndex = Object.keys(this.forcesDatasets).length > 0 
                ? Math.min(...Object.keys(this.forcesDatasets).map(k => parseInt(k)))
                : 0;
            this.selectedAnimationForForces = availableIndex < this.animations.length ? availableIndex : 0;
        } else if (this.selectedAnimationForForces > index) {
            // Decrement if the selected index is after the deleted one
            this.selectedAnimationForForces = this.selectedAnimationForForces - 1;
        }

        // Update selectedAnimationForMarkers if it references the deleted animation
        if (this.selectedAnimationForMarkers === index) {
            // Find the first available animation with markers, or default to 0
            const availableIndex = Object.keys(this.markersDatasets).length > 0 
                ? Math.min(...Object.keys(this.markersDatasets).map(k => parseInt(k)))
                : 0;
            this.selectedAnimationForMarkers = availableIndex < this.animations.length ? availableIndex : 0;
        } else if (this.selectedAnimationForMarkers !== null && this.selectedAnimationForMarkers > index) {
            // Decrement if the selected index is after the deleted one
            this.selectedAnimationForMarkers = this.selectedAnimationForMarkers - 1;
        }
  
        // Rebuild meshes and text sprites with correct indices
        this.reindexSubjects(index);
  
        if (this.animations.length > 0) {
            this.frames = this.animations[0].data.time;
            if (this.animations.length > 1) {
                this.syncAllAnimations();
            }
        } else {
            // Reset to initial state when no animations remain
            this.frames = [];
            this.frame = 0;
            this.time = '0.000';
            this.trial = null;
            this.playing = false;
            this.frameAccumulator = 0;
  
            // Clear all timelapse meshes
            this.clearTimelapse();
  
            // Clean up the scene completely
            if (this.scene) {
                // Remove all objects from the scene except camera and lights
                const objectsToRemove = [];
                this.scene.traverse((object) => {
                    // Skip lights and camera
                    if (object instanceof THREE.Light || object instanceof THREE.Camera || object === this.scene) {
                        return;
                    }
                    objectsToRemove.push(object);
                });
  
                // Remove collected objects
                objectsToRemove.forEach(object => {
                    if (object.parent) {
                        object.parent.remove(object);
                    }
                });
  
                // Dispose of all geometries and materials
                this.clearAllGeometries();
  
                // Render empty scene
                if (this.renderer) {
                    this.renderer.render(this.scene, this.camera);
                }
  
                // Remove the WebGL canvas from the DOM to fully clean up
                if (this.renderer && this.renderer.domElement) {
                    const container = this.$refs.mocap;
                    if (container && container.contains(this.renderer.domElement)) {
                        container.removeChild(this.renderer.domElement);
                    }
  
                    // Dispose of the renderer itself
                    this.renderer.dispose();
                    this.renderer = null;
                    this.scene = null;
                }
            }
        }
  
        // Force render update
        if (this.renderer) {
            this.renderer.render(this.scene, this.camera);
        }
  
        // Save settings after deletion
        this.saveSettings();
    },
    reindexSubjects(deletedIndex) {
        // Reindex all mesh keys and text sprites after subject deletion
        const oldMeshes = { ...this.meshes };
        const oldTextSprites = { ...this.textSprites };
  
        // Clear existing meshes and text sprites
        this.meshes = {};
        this.textSprites = {};
  
        // Reindex meshes
        Object.keys(oldMeshes).forEach(key => {
            const match = key.match(/^anim(\d+)_(.+)$/);
            if (match) {
                const oldIndex = parseInt(match[1]);
                const meshName = match[2];
  
                // Calculate new index based on deleted index
                // If oldIndex < deletedIndex: newIndex = oldIndex (no change)
                // If oldIndex > deletedIndex: newIndex = oldIndex - 1 (decrement by 1)
                let newIndex = oldIndex;
                if (oldIndex > deletedIndex) {
                    newIndex = oldIndex - 1;
                }
                // Skip if this was the deleted index
                if (oldIndex === deletedIndex) {
                    return;
                }
  
                // Validate newIndex is within bounds
                if (newIndex >= 0 && newIndex < this.animations.length) {
                    const newKey = `anim${newIndex}_${meshName}`;
                    this.meshes[newKey] = oldMeshes[key];
  
                    // Update mesh color to match current animation color
                    const mesh = this.meshes[newKey];
                    if (mesh && this.colors[newIndex]) {
                        mesh.traverse((child) => {
                            if (child instanceof THREE.Mesh) {
                                child.material.color.copy(this.colors[newIndex]);
                                child.material.needsUpdate = true;
                            }
                        });
                    }
                }
            }
        });
  
        // Reindex text sprites
        Object.keys(oldTextSprites).forEach(key => {
            const match = key.match(/^text_(\d+)$/);
            if (match) {
                const oldIndex = parseInt(match[1]);
  
                // Calculate new index based on deleted index
                // If oldIndex < deletedIndex: newIndex = oldIndex (no change)
                // If oldIndex > deletedIndex: newIndex = oldIndex - 1 (decrement by 1)
                let newIndex = oldIndex;
                if (oldIndex > deletedIndex) {
                    newIndex = oldIndex - 1;
                }
                // Skip if this was the deleted index
                if (oldIndex === deletedIndex) {
                    return;
                }
  
                // Validate newIndex is within bounds
                if (newIndex >= 0 && newIndex < this.animations.length) {
                    const newKey = `text_${newIndex}`;
                    this.textSprites[newKey] = oldTextSprites[key];
  
                    // Update text sprite content and color
                    this.updateTextSpriteColor(newIndex, this.formatColor(this.colors[newIndex]));
                }
            }
        });
    },
    updateAlpha(animationIndex, value) {
        // Update the alpha value for the specified animation
        console.log(`[updateAlpha] Updating alpha for index ${animationIndex} to ${value}`);
        this.$set(this.alphaValues, animationIndex, value); // Use $set for reactivity
  
        const isTransparent = value < 1.0;
        // Update all meshes for this animation
        Object.keys(this.meshes).forEach(key => {
            if (key.startsWith(`anim${animationIndex}_`)) {
                const mesh = this.meshes[key];
                mesh.traverse((child) => {
                    if (child instanceof THREE.Mesh && child.material) {
                        const mat = child.material;
                        const wasTransparent = mat.transparent;
                        mat.opacity = value;
                        mat.transparent = isTransparent;
                        mat.depthWrite = !isTransparent; // Disable depth write for transparent meshes (major perf win)
                        if (wasTransparent !== isTransparent) mat.needsUpdate = true;
                    }
                });
            }
        });
  
        // Render the scene with updated transparency
        if (this.renderer) {
            this.renderer.render(this.scene, this.camera);
        }
        this.saveSettings(); // Save light intensity setting
    },
    initializeAlphaValue(index) {
        // Set default opacity to 0.8, which matches what we set when creating materials
        if (this.alphaValues[index] === undefined) { // Check specifically for undefined
            this.$set(this.alphaValues, index, 1.0); // Default to 1.0 (fully opaque)
        }
        // Initialize RGB values
        this.initializeRgbValues(index);
    },
    initializeRgbValues(index) {
      if (!this.rgbValues[index]) {
        this.$set(this.rgbValues, index, { r: 128, g: 128, b: 128 });
      }
    },
    updateRgbColor(index) {
      const { r, g, b } = this.rgbValues[index];
      const colorHex = `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
      this.updateSubjectColor(index, colorHex);
    },
    prepareTransparencyMenu(index) {
        // Get the current opacity from the first mesh we find for this animation
        let currentOpacity = null;
  
        Object.keys(this.meshes).forEach(key => {
            if (key.startsWith(`anim${index}_`) && currentOpacity === null) {
                const mesh = this.meshes[key];
                mesh.traverse((child) => {
                    if (child instanceof THREE.Mesh && currentOpacity === null) {
                        currentOpacity = child.material.opacity;
                    }
                });
            }
        });
  
        // If we found an opacity value, update the alphaValues array
        if (currentOpacity !== null) {
            this.$set(this.alphaValues, index, currentOpacity);
        }
        // If not found, initialize with default
        else {
            this.initializeAlphaValue(index);
        }
    },
    toggleSubjectVisibility(index) {
        // Toggle the visibility state
        this.animations[index].visible = !this.animations[index].visible;
  
        // Update all meshes for this animation
        Object.keys(this.meshes).forEach(key => {
            if (key.startsWith(`anim${index}_`)) {
                const mesh = this.meshes[key];
                mesh.visible = this.animations[index].visible;
            }
        });
  
        // Update text sprite visibility
        const sprite = this.textSprites[`text_${index}`];
        if (sprite) {
            sprite.visible = this.animations[index].visible;
        }
  
        // Render the scene with updated visibility
        if (this.renderer) {
            this.renderer.render(this.scene, this.camera);
        }
    },
    async openEyedropper(index) {
      if (!window.EyeDropper) {
        alert("Your browser doesn't support the Eyedropper API.");
        return;
      }
  
      const eyedropper = new window.EyeDropper(); // Use window.EyeDropper
      try {
        const result = await eyedropper.open();
        // result.sRGBHex contains the selected color
        console.log(`Eyedropper selected color: ${result.sRGBHex} for subject ${index}`);
        this.updateSubjectColor(index, result.sRGBHex);
      } catch (e) {
        console.log('Eyedropper cancelled or failed:', e);
        // Handle cancellation or error (e.g., user presses Esc)
      }
    },
    async openBackgroundEyedropper() {
      if (!window.EyeDropper) {
        alert("Your browser doesn't support the Eyedropper API.");
        return;
      }
  
      const eyedropper = new window.EyeDropper();
      try {
        const result = await eyedropper.open();
        // result.sRGBHex contains the selected color
        console.log(`Eyedropper selected color for background: ${result.sRGBHex}`);
        this.updateBackgroundColor(result.sRGBHex);
      } catch (e) {
        console.log('Eyedropper cancelled or failed:', e);
      }
    },
    async openGroundEyedropper() {
      if (!this.showGround) return;
  
      if (!window.EyeDropper) {
        alert("Your browser doesn't support the Eyedropper API.");
        return;
      }
  
      const eyedropper = new window.EyeDropper();
      try {
        const result = await eyedropper.open();
        // result.sRGBHex contains the selected color
        console.log(`Eyedropper selected color for ground: ${result.sRGBHex}`);
        this.updateGroundColor(result.sRGBHex);
      } catch (e) {
        console.log('Eyedropper cancelled or failed:', e);
      }
    },
    loadSettings() {
      const savedSettings = localStorage.getItem('opencapVisualizerSettings');
      console.log('Loading settings from localStorage:', savedSettings);
      if (savedSettings) {
        try {
          const settings = JSON.parse(savedSettings);
          console.log('Loading settings from localStorage:', settings);
  
          // Apply settings to data properties
          if (settings.backgroundColor) this.backgroundColor = settings.backgroundColor;
          if (settings.groundColor) this.groundColor = settings.groundColor;
          if (settings.groundOpacity !== undefined) this.groundOpacity = settings.groundOpacity;
          if (settings.groundPositionY !== undefined) this.groundPositionY = settings.groundPositionY;
          if (settings.groundSize !== undefined) {
            const v = Number(settings.groundSize);
            this.groundSize = Math.min(500, Math.max(2, isNaN(v) ? 200 : v));
          }
          if (settings.showGround !== undefined) this.showGround = settings.showGround;
          if (settings.useGroundTexture !== undefined) this.useGroundTexture = settings.useGroundTexture;
          if (settings.useCheckerboard !== undefined) this.useCheckerboard = settings.useCheckerboard;
          if (settings.playSpeed !== undefined) this.playSpeed = settings.playSpeed;
          if (settings.recordingFormat) this.recordingFormat = settings.recordingFormat;
          if (settings.videoBitrate) this.videoBitrate = settings.videoBitrate;
          if (settings.loopCount !== undefined) this.loopCount = settings.loopCount;
          if (settings.isLooping !== undefined) this.isLooping = settings.isLooping;
          if (settings.captureMode) this.captureMode = settings.captureMode;
                  // Marker settings removed
          if (settings.showSidebar !== undefined) this.showSidebar = settings.showSidebar;
          if (settings.videoPosition) this.videoPosition = settings.videoPosition;
          if (settings.videoSize) this.videoSize = settings.videoSize;
          if (settings.videoMinimized !== undefined) this.videoMinimized = settings.videoMinimized;
          if (settings.videoOverlayMode !== undefined) this.videoOverlayMode = settings.videoOverlayMode;
          if (settings.videoOverlayOpacity !== undefined) {
            const clampedOpacity = Math.min(Math.max(Number(settings.videoOverlayOpacity) || 0.65, 0.1), 1);
            this.videoOverlayOpacity = parseFloat(clampedOpacity.toFixed(2));
          }
          if (settings.videoPlaneSettings) {
            this.videoPlaneSettings = {
              ...this.videoPlaneSettings,
              ...settings.videoPlaneSettings
            };
          }
          // Force timelapseMode to false by default
          this.timelapseMode = false;
          if (settings.timelapseInterval) this.timelapseInterval = settings.timelapseInterval;
          if (settings.timelapseOpacity !== undefined) this.timelapseOpacity = settings.timelapseOpacity;
        if (settings.showTimelapseSettings !== undefined) this.showTimelapseSettings = settings.showTimelapseSettings;
          if (settings.recentSubjectColors) this.recentSubjectColors = settings.recentSubjectColors;
          if (settings.showCameraControls !== undefined) this.showCameraControls = settings.showCameraControls;
          // Backwards compat: older versions only stored a boolean "splitView".
          if (settings.splitViewCount !== undefined) {
            const n = Math.max(1, Math.min(4, Math.floor(settings.splitViewCount)));
            if (n > 1) this._pendingSplitViewCount = n;
          } else if (settings.splitView) {
            this._pendingSplitViewCount = 2;
          }
          if (settings.enableShadows !== undefined) this.enableShadows = settings.enableShadows;
          // Legacy support: migrate old enableLights to enableShadows (inverted logic)
          if (settings.enableLights !== undefined && settings.enableShadows === undefined) {
            this.enableShadows = !settings.enableLights;
          }
          if (settings.syncMode) this.syncMode = settings.syncMode;
          if (typeof settings.syncReferenceFrame === 'number') this.syncReferenceFrame = settings.syncReferenceFrame;

        } catch (e) {
          console.error('Error parsing settings from localStorage:', e);
          localStorage.removeItem('opencapVisualizerSettings'); // Clear corrupted data
        }
                    } else {
        console.log('No saved settings found in localStorage.');
      }
    },
  
    // Method to save settings to localStorage
    saveSettings() {
      if (this.isHeadlessMode) {
        return;
      }
      console.log('Saving settings to localStorage...');
        const settings = {
        backgroundColor: this.backgroundColor,
        groundColor: this.groundColor,
        groundOpacity: this.groundOpacity,
        groundPositionY: this.groundPositionY,
        groundSize: this.groundSize,
        showGround: this.showGround,
        useGroundTexture: this.useGroundTexture,
        useCheckerboard: this.useCheckerboard,
        playSpeed: this.playSpeed,
        recordingFormat: this.recordingFormat,
        videoBitrate: this.videoBitrate,
        loopCount: this.loopCount,
        isLooping: this.isLooping,
        captureMode: this.captureMode,
                  // Marker settings removed
        showSidebar: this.showSidebar,
        videoPosition: this.videoPosition,
        videoSize: this.videoSize,
        videoMinimized: this.videoMinimized,
        videoOverlayMode: this.videoOverlayMode,
        videoOverlayOpacity: this.videoOverlayOpacity,
        videoPlaneSettings: this.videoPlaneSettings,
        timelapseMode: this.timelapseMode,
        timelapseInterval: this.timelapseInterval,
        timelapseOpacity: this.timelapseOpacity,
      showTimelapseSettings: this.showTimelapseSettings,
        recentSubjectColors: this.recentSubjectColors, // Save recent colors
        showCameraControls: this.showCameraControls, // Save camera controls visibility
        splitViewCount: this.splitViewCount, // Save split view panel count (1-4)
        enableShadows: this.enableShadows, // Save shadow state
        syncMode: this.syncMode,
        syncReferenceFrame: this.syncReferenceFrame,
      };
      try {
        localStorage.setItem('opencapVisualizerSettings', JSON.stringify(settings));
        console.log('Settings saved successfully:', settings);
      } catch (e) {
        console.error('Error saving settings to localStorage:', e);
      }
    },
  
    // Apply scene-related settings after scene initialization
    applyLoadedSceneSettings() {
      console.log('[applyLoadedSceneSettings] Applying settings to the scene...');
      console.log('[applyLoadedSceneSettings] Scene exists:', !!this.scene, 'Renderer exists:', !!this.renderer);
      if (!this.scene || !this.renderer) return;
  
      console.log(`[applyLoadedSceneSettings] Applying Background: ${this.backgroundColor}, Ground: ${this.groundColor}, ShowGround: ${this.showGround}, UseTexture: ${this.useGroundTexture}, UseChecker: ${this.useCheckerboard}`);
      // Background color
      this.updateBackgroundColor(this.backgroundColor);
  
      // Ground settings
      if (this.groundMesh) {
          this.groundMesh.visible = this.showGround;
          this.groundMesh.position.y = this.groundPositionY;
          this.updateGroundColor(this.groundColor); // Update color first
  
          // Apply texture settings
          const oldMaterial = this.groundMesh.material;
          const isTransparent = this.groundOpacity < 1.0;
          if (this.useGroundTexture) {
              const textureToUse = this.useCheckerboard ? this.groundTexture : this.gridTexture;
              if (!textureToUse && !this.useCheckerboard) {
                // Ensure grid texture is loaded if needed
                this.loadGridTexture();
              }
              this.groundMesh.material = new THREE.MeshPhongMaterial({
                  map: this.useCheckerboard ? this.groundTexture : this.gridTexture,
                  side: THREE.DoubleSide,
                  color: new THREE.Color(this.groundColor),
                  opacity: this.groundOpacity,
                  transparent: isTransparent,
                  depthWrite: !isTransparent
                            });
                        } else {
              this.groundMesh.material = new THREE.MeshPhongMaterial({
                  color: new THREE.Color(this.groundColor),
                  side: THREE.DoubleSide,
                  opacity: this.groundOpacity,
                  transparent: isTransparent,
                  depthWrite: !isTransparent
              });
          }
          if (oldMaterial && oldMaterial !== this.groundMesh.material) {
            oldMaterial.dispose();
          }
          this.updateGroundSize(); // Apply ground size and texture repeat after material
                    } else {
          console.warn('[applyLoadedSceneSettings] Ground mesh not ready when applying settings.');
          console.warn('[applyLoadedSceneSettings] Ground mesh not ready.');
      }
      
      // Apply lighting state - remove old lights and setup new ones based on shadow setting
      this.removeAllLights();
      if (this.enableShadows) {
          this.setupShadowLights();
      } else {
          this.setupNonShadowLights();
      }
  
      // Marker settings that affect meshes
              // Marker functionality removed
      // Apply marker visibility (don't toggle, just update current frame visibility)
                  // Marker functionality removed

      // If split view was enabled in the saved settings, turn it on now that the scene exists.
      if (this._pendingSplitViewCount && this._pendingSplitViewCount > 1 && this.splitViewCount === 1) {
        const desired = this._pendingSplitViewCount;
        this._pendingSplitViewCount = 0;
        this.$nextTick(() => {
          this.setSplitViewCount(desired);
        });
      }

      // Re-render to apply all changes
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }
    },
  },
}
