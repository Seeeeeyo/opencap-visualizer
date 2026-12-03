import * as THREE from 'three'

export default {
  methods: {
    toggleTimelapseMode() {
        if (!this.timelapseMode) {
          // Clear existing timelapse meshes when turning off
          this.clearTimelapse();
        } else {
          // Reset frame count when turning on
          this.timelapseFrameCount = 0;
          // Expand the section when enabling timelapse mode
          this.showTimelapseDetails = true;
        }
      },
  
      updateTimelapse() {
        // Clear existing timelapse and start fresh with new interval
        this.clearTimelapse();
        this.timelapseFrameCount = 0;
      },
  
      clearTimelapse() {
        // Remove all timelapse meshes from scene
        Object.values(this.timelapseMeshes).forEach(({mesh}) => {
          if (mesh) {
            this.scene.remove(mesh);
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
        });
        this.timelapseMeshes = {};
        this.timelapseGroups = {};
        this.timelapseFrameCount = 0;
  
        // Re-render the scene
        if (this.renderer) {
          this.renderer.render(this.scene, this.camera);
        }
      },
  
      createTimelapseMesh(animationIndex, body, geom, position, rotation, scale) {
        // Use sequential counter for mesh ID
        if (!this.timelapseCounter) {
          this.timelapseCounter = 1;
        }
        const meshId = this.timelapseCounter++;
        const meshKey = `timelapse_${meshId}`;
  
        // Clone the original mesh
        const originalMesh = this.meshes[`anim${animationIndex}_${body}${geom}`];
        if (!originalMesh) return;
  
        const clone = originalMesh.clone();
  
        // Set position and rotation
        clone.position.copy(position);
        clone.quaternion.copy(rotation);
  
        // Apply scale
        clone.scale.copy(scale);
  
        // Make material more transparent for timelapse
        clone.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            const material = child.material.clone();
            material.transparent = true;
            material.opacity = this.timelapseOpacity;
            child.material = material;
          }
        });
  
        // Add to scene and store reference
        this.scene.add(clone);
  
        // Store metadata with the mesh
        this.timelapseMeshes[meshKey] = {
          mesh: clone,
          frame: this.frame,
          animIndex: animationIndex,
          body: body,
          geom: geom,
          id: meshId
        };
  
        // Update timelapse groups for management
        if (!this.timelapseGroups[animationIndex]) {
          this.$set(this.timelapseGroups, animationIndex, []);
        }
        if (!this.timelapseGroups[animationIndex].includes(this.frame)) {
          this.timelapseGroups[animationIndex].push(this.frame);
          // Sort frames in ascending order
          this.timelapseGroups[animationIndex].sort((a, b) => a - b);
        }
  
        this.timelapseFrameCount++;
      },
  
      updateTimelapseOpacity() {
        // Update opacity for all existing timelapse meshes
        Object.values(this.timelapseMeshes).forEach(mesh => {
          if (mesh) {
            mesh.traverse((child) => {
              if (child instanceof THREE.Mesh) {
                child.material.opacity = this.timelapseOpacity;
                child.material.needsUpdate = true;
              }
            });
          }
        });
  
        // Re-render the scene
        if (this.renderer) {
          this.renderer.render(this.scene, this.camera);
        }
      },
  
      restoreTimelapseFromShare(timelapseData) {
        // Enable timelapse mode
        this.timelapseMode = true;
        this.timelapseInterval = timelapseData.interval || 5;
        this.timelapseOpacity = timelapseData.opacity !== undefined ? timelapseData.opacity : 0.3;
        
        // Clear any existing timelapse meshes
        this.clearTimelapse();
        
        // Reset counter
        this.timelapseCounter = 1;
        
        // Restore each timelapse mesh
        if (timelapseData.meshes && Array.isArray(timelapseData.meshes)) {
          timelapseData.meshes.forEach((meshData) => {
            const { frame, animIndex, body, geom, position, rotation, scale } = meshData;
            
            // Get the original mesh to clone from
            const originalMesh = this.meshes[`anim${animIndex}_${body}${geom}`];
            if (!originalMesh) {
              console.warn(`Could not find original mesh for timelapse: anim${animIndex}_${body}${geom}`);
              return;
            }
            
            // Create the timelapse mesh
            const meshId = this.timelapseCounter++;
            const meshKey = `timelapse_${meshId}`;
            
            const clone = originalMesh.clone();
            
            // Set position, rotation, and scale from stored data
            clone.position.set(position[0], position[1], position[2]);
            clone.quaternion.set(rotation[0], rotation[1], rotation[2], rotation[3]);
            clone.scale.set(scale[0], scale[1], scale[2]);
            
            // Apply timelapse opacity
            clone.traverse((child) => {
              if (child instanceof THREE.Mesh) {
                const material = child.material.clone();
                material.transparent = true;
                material.opacity = this.timelapseOpacity;
                child.material = material;
              }
            });
            
            // Add to scene
            this.scene.add(clone);
            
            // Store metadata
            this.timelapseMeshes[meshKey] = {
              mesh: clone,
              frame: frame,
              animIndex: animIndex,
              body: body,
              geom: geom,
              id: meshId
            };
            
            // Update timelapse groups
            if (!this.timelapseGroups[animIndex]) {
              this.$set(this.timelapseGroups, animIndex, []);
            }
            if (!this.timelapseGroups[animIndex].includes(frame)) {
              this.timelapseGroups[animIndex].push(frame);
              this.timelapseGroups[animIndex].sort((a, b) => a - b);
            }
            
            this.timelapseFrameCount++;
          });
        }
        
        // Re-render the scene
        if (this.renderer) {
          this.renderer.render(this.scene, this.camera);
        }
        
        console.log(`Restored ${this.timelapseFrameCount} timelapse meshes from shared data`);
      },
  
      deleteTimelapseGroup(animIndex) {
        // Count meshes before deletion
        const beforeCount = Object.keys(this.timelapseMeshes).length;
        const toDelete = [];
  
        // First collect all keys to delete (without modifying during iteration)
        Object.entries(this.timelapseMeshes).forEach(([key, value]) => {
          if (value.animIndex === animIndex) {
            toDelete.push(key);
          }
        });
  
        // Now delete and remove meshes
        toDelete.forEach(key => {
          const data = this.timelapseMeshes[key];
  
          if (data && data.mesh) {
            // First check if the mesh is actually in the scene
            if (this.scene && this.scene.children && this.scene.children.includes(data.mesh)) {
              this.scene.remove(data.mesh);
            }
  
            // Dispose resources
            data.mesh.traverse((child) => {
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
  
          // Remove from timelapseMeshes
          delete this.timelapseMeshes[key];
        });
  
        // Remove the group from timelapseGroups
        if (this.timelapseGroups && this.timelapseGroups[animIndex] !== undefined) {
          this.$delete(this.timelapseGroups, animIndex);
        }
  
        // Force re-render
        if (this.renderer) {
          this.renderer.render(this.scene, this.camera);
        }
      },
  
      deleteTimelapseFrame(animIndex, frame) {
        // Count meshes before deletion
        const beforeCount = Object.keys(this.timelapseMeshes).length;
        const toDelete = [];
  
        // First collect all keys to delete
        Object.entries(this.timelapseMeshes).forEach(([key, value]) => {
          // Convert to numbers for comparison
          const dataFrame = Number(value.frame);
          const targetFrame = Number(frame);
          const dataAnimIndex = Number(value.animIndex);
          const targetAnimIndex = Number(animIndex);
  
          if (dataAnimIndex === targetAnimIndex && dataFrame === targetFrame) {
            toDelete.push(key);
          }
        });
  
        // Now delete and remove meshes
        toDelete.forEach(key => {
          const data = this.timelapseMeshes[key];
  
          if (data && data.mesh) {
            // Check if mesh is in scene
            if (this.scene.children.includes(data.mesh)) {
              this.scene.remove(data.mesh);
            }
  
            // Dispose resources
            data.mesh.traverse((child) => {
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
  
          // Remove from timelapseMeshes
          delete this.timelapseMeshes[key];
        });
  
        // Remove the frame from the group
        const frameIndex = this.timelapseGroups[animIndex].indexOf(Number(frame));
        if (frameIndex !== -1) {
          this.timelapseGroups[animIndex].splice(frameIndex, 1);
        }
  
        // If no more frames in this group, remove the group
        if (this.timelapseGroups[animIndex].length === 0) {
          this.$delete(this.timelapseGroups, animIndex);
        }
  
        // Force re-render
        if (this.renderer) {
          this.renderer.render(this.scene, this.camera);
        }
      },
      getMeshIdForFrame(animIndex, frame) {
        // Find the mesh ID for this frame and animation
        const mesh = Object.values(this.timelapseMeshes).find(m => {
          // Convert to numbers to ensure exact comparison
          const dataFrame = Number(m.frame);
          const targetFrame = Number(frame);
          const dataAnimIndex = Number(m.animIndex);
          const targetAnimIndex = Number(animIndex);
  
          return dataAnimIndex === targetAnimIndex && dataFrame === targetFrame;
        });
  
        return mesh ? mesh.id : 'N/A';
      },
      getMeshKeysForAnimation(index) {
        return Object.keys(this.meshes).filter(key => key.startsWith(`anim${index}_`));
      },
      getMeshName(meshKey) {
        // Format of key is anim{index}_{body}{geom} (no separator between body and geom)
        const match = meshKey.match(/^anim(\d+)_(.*)$/);
        if (!match) return meshKey;
        const index = parseInt(match[1], 10);
        const bodyAndGeom = match[2];

        // Resolve display name from animation's body + geometry so we show actual bone/body names
        const anim = this.animations[index];
        if (anim && anim.data && anim.data.bodies) {
          for (const bodyName of Object.keys(anim.data.bodies)) {
            const geoms = anim.data.bodies[bodyName].attachedGeometries || [];
            for (const geom of geoms) {
              if (meshKey === `anim${index}_${bodyName}${geom}`) {
                // If this body has multiple geometries, append geom for uniqueness
                const showGeom = geoms.length > 1 ? ` (${geom})` : '';
                return bodyName + showGeom;
              }
            }
          }
        }

        // Fallback: try _lvs/_rvs pattern for hand bones
        if (bodyAndGeom.includes('_lvs') || bodyAndGeom.includes('_rvs')) {
          const boneName = bodyAndGeom.split('_')[0];
          return boneName;
        }
        // Fallback: strip common extension so "pelvispelvis.vtk" -> "pelvispelvis"
        const withoutExt = bodyAndGeom.replace(/\.(vtk|vtp|obj)$/i, '');
        return withoutExt || bodyAndGeom;
      },
      _updateLiveBodyStyleForMesh(meshKey, visible) {
        if (!this.liveMode || Object.keys(this.liveAnimationIndices).length === 0) return;

        const animMatch = meshKey.match(/^anim(\d+)_(.+)$/);
        if (!animMatch) return;
        const animIdx = parseInt(animMatch[1]);
        const bodyAndGeom = animMatch[2];

        const subjectId = Object.keys(this.liveAnimationIndices).find(
          id => this.liveAnimationIndices[id] === animIdx
        );
        if (!subjectId) return;

        const anim = this.animations[animIdx];
        if (!anim || !anim.data || !anim.data.bodies) return;

        let foundBody = null, foundGeom = null;
        outer: for (const [bodyName, bd] of Object.entries(anim.data.bodies)) {
          for (const geom of (bd.attachedGeometries || [])) {
            if (bodyName + geom === bodyAndGeom) {
              foundBody = bodyName;
              foundGeom = geom;
              break outer;
            }
          }
        }
        if (!foundBody || !foundGeom) return;

        if (!this.liveBodyStyle[subjectId]) {
          this.$set(this.liveBodyStyle, subjectId, {});
        }
        if (!this.liveBodyStyle[subjectId][foundBody]) {
          this.$set(this.liveBodyStyle[subjectId], foundBody, {});
        }
        if (!this.liveBodyStyle[subjectId][foundBody].geometries) {
          this.$set(this.liveBodyStyle[subjectId][foundBody], 'geometries', {});
        }
        this.$set(this.liveBodyStyle[subjectId][foundBody].geometries, foundGeom, { visible });
      },

      forEachMeshMaterial(object3d, callback) {
        if (!object3d) return;
        object3d.traverse((child) => {
          if (!(child instanceof THREE.Mesh) || !child.material) return;
          const materials = Array.isArray(child.material) ? child.material : [child.material];
          materials.forEach((material) => {
            if (material) callback(material, child);
          });
        });
      },

      applyOpacityToMesh(mesh, opacity) {
        if (!mesh) return false;
        const clampedOpacity = Math.max(0, Math.min(1, opacity));
        const isTransparent = clampedOpacity < 1.0;
        let changed = false;

        this.forEachMeshMaterial(mesh, (material) => {
          const transparencyChanged = material.transparent !== isTransparent;
          const opacityChanged = material.opacity !== clampedOpacity;
          const depthWriteChanged = material.depthWrite !== !isTransparent;
          if (!transparencyChanged && !opacityChanged && !depthWriteChanged) return;

          material.opacity = clampedOpacity;
          material.transparent = isTransparent;
          material.depthWrite = !isTransparent;
          if (transparencyChanged) material.needsUpdate = true;
          changed = true;
        });

        return changed;
      },

      toggleMeshVisibility(meshKey) {
        const mesh = this.meshes[meshKey];
        if (mesh) {
          const newVisible = !mesh.visible;
          mesh.visible = newVisible;
          this._updateLiveBodyStyleForMesh(meshKey, newVisible);
          this.renderer.render(this.scene, this.camera);
        }
      },
      getMeshItemOpacity(meshKey) {
        return this.meshOpacities[meshKey] !== undefined ? this.meshOpacities[meshKey] : 1.0;
      },
      updateMeshItemOpacity(meshKey, value, options = {}) {
        const opacity = Math.max(0, Math.min(1, value));
        const shouldRender = options.render !== false;
        if (this.meshOpacities[meshKey] !== opacity) {
          this.$set(this.meshOpacities, meshKey, opacity);
        }
        const mesh = this.meshes[meshKey];
        if (!mesh) return;
        const changed = this.applyOpacityToMesh(mesh, opacity);
        if (changed && shouldRender && this.renderer) {
          this.renderer.render(this.scene, this.camera);
        }
      },
      setGroupOpacity(items, opacityValue) {
        items.forEach(item => {
          this.updateMeshItemOpacity(item.key, opacityValue);
        });
      },
      getGroupOpacityDisplay(items) {
        if (!items || items.length === 0) return 0;
        const avg = items.reduce((sum, item) => sum + this.getMeshItemOpacity(item.key), 0) / items.length;
        return Math.round((1 - avg) * 100);
      },
      getGroupedMeshes(index) {
        const meshKeys = this.getMeshKeysForAnimation(index);
        const groups = {};
        const anim = this.animations[index];

        meshKeys.forEach(key => {
          let groupName = 'other';
          let displayName = key;

          if (anim && anim.data && anim.data.bodies) {
            outer: for (const bodyName of Object.keys(anim.data.bodies)) {
              const geoms = anim.data.bodies[bodyName].attachedGeometries || [];
              for (const geom of geoms) {
                if (key === `anim${index}_${bodyName}${geom}`) {
                  groupName = bodyName;
                  // Show geometry filename (no extension) when body has multiple geometries
                  displayName = geoms.length > 1
                    ? geom.replace(/\.(vtk|vtp|obj)$/i, '')
                    : bodyName;
                  break outer;
                }
              }
            }
          } else {
            // Fallback for meshes without animation data
            displayName = this.getMeshName(key);
          }

          if (!groups[groupName]) groups[groupName] = [];
          groups[groupName].push({ key, name: displayName });
        });

        return groups;
      },
      toggleGroupVisibility(animIndex, groupName, items) {
        const hasVisibleMesh = items.some(item =>
          this.meshes[item.key] && this.meshes[item.key].visible !== false
        );
        const newVisibility = !hasVisibleMesh;

        items.forEach(item => {
          if (this.meshes[item.key]) {
            this.meshes[item.key].visible = newVisibility;
            this._updateLiveBodyStyleForMesh(item.key, newVisibility);
          }
        });

        if (this.renderer) {
          this.renderer.render(this.scene, this.camera);
        }
      },
      isGroupVisible(items) {
        // Check if any mesh in this group is visible
        return items.some(item =>
          this.meshes[item.key] && this.meshes[item.key].visible !== false
        );
      },
      clearAllGeometries() {
        // Dispose of all geometries and materials for clean memory usage
        THREE.Cache.clear();
  
        // Helper function to dispose material
        const disposeMaterial = (material) => {
            if (material.map) material.map.dispose();
            if (material.lightMap) material.lightMap.dispose();
            if (material.bumpMap) material.bumpMap.dispose();
            if (material.normalMap) material.normalMap.dispose();
            if (material.specularMap) material.specularMap.dispose();
            if (material.envMap) material.envMap.dispose();
            material.dispose();
        };
  
        // Save references to marker meshes before clearing
        const markerKeys = Object.keys(this.markerMeshes);
  
        // Process all scene objects and dispose geometries and materials
        this.scene.traverse(object => {
            // Skip marker meshes - we want to keep them
            if (markerKeys.length > 0 && Object.values(this.markerMeshes).includes(object)) {
                return;
            }
  
            if (object instanceof THREE.Mesh) {
                if (object.geometry) {
                    object.geometry.dispose();
                }
  
                if (object.material) {
                    if (Array.isArray(object.material)) {
                        object.material.forEach(material => disposeMaterial(material));
                    } else {
                        disposeMaterial(object.material);
                    }
                }
            } else if (object instanceof THREE.Sprite) {
                if (object.material && object.material.map) {
                    object.material.map.dispose();
                }
                if (object.material) object.material.dispose();
            }
        });
  
        // Reset meshes and text sprites but keep marker meshes
        this.meshes = {};
        this.textSprites = {};
        this.timelapseMeshes = {};
        this.timelapseGroups = {};
        this.disposeVideoPlane();
    },
  },
}
