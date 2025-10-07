// popup.js -- CON FUNZIONALITÀ DI RITAGLIO, DRAG&DROP, SELEZIONE, LAYOUT PPT, FILTRI, PRESET E LOG AZIONI

document.addEventListener('DOMContentLoaded', () => {
    // MODIFICA 1b: Funzione ausiliaria per ottenere le dimensioni di un'immagine da un data URL
const getImageDimensions = (dataUrl) => {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
        img.onerror = (err) => reject(err);
        img.src = dataUrl;
    });
};
    // --- Elementi DOM ---
    const startButton = document.getElementById('startButton');
    const clearButton = document.getElementById('clearButton');
    const fileInput = document.getElementById('excelFile');
    const textUrlsInput = document.getElementById('textUrls');
    const statusDiv = document.getElementById('status');
    const screenshotsContainer = document.getElementById('screenshots-container');
    const downloadAllButton = document.getElementById('downloadAllButton');
    const generatePptButton = document.getElementById('generatePptButton');
    const groupButton = document.getElementById('groupButton'); 

    // Opzioni Cattura
    const removePopupsCheckbox = document.getElementById('removePopups');
    const enableZoomCheckbox = document.getElementById('enableZoom');
    const initialDelayInput = document.getElementById('initialDelay');
    const screenshotDelayInput = document.getElementById('screenshotDelay');
    const carouselSwipeDelayInput = document.getElementById('carouselSwipeDelay');
    const captureCarouselCheckbox = document.getElementById('captureCarousel');
    const maxCarouselSlidesInput = document.getElementById('maxCarouselSlides');
    
    // Opzioni Excel
    const excelOptionsBox = document.getElementById('excel-options-box');
    const sourceSelector = document.getElementById('sourceSelector');
    const columnSelector = document.getElementById('columnSelector');
    const sheetPreviewContainer = document.getElementById('sheet-preview-container');
    const sheetPreviewTable = document.getElementById('sheet-preview-table');
    const fullscreenPreviewButton = document.getElementById('fullscreenPreviewButton');
    
    // Riferimenti Modale Lightbox
    const modal = document.getElementById('lightbox-modal');
    const modalImg = document.getElementById('lightbox-img');
    const closeModalButton = document.getElementById('lightbox-close');
    const cropButton = document.getElementById('cropButton');
    const saveCropButton = document.getElementById('saveCropButton');
    const deleteModalButton = document.getElementById('deleteModalButton');
    const globalCropButton = document.getElementById('globalCropButton');
    const prevModalButton = document.getElementById('prevModalButton');
    const nextModalButton = document.getElementById('nextModalButton');
    // Riferimenti per Preset e Log
    const saveAsPresetButton = document.getElementById('saveAsPresetButton');
    const cropPresetSelector = document.getElementById('cropPresetSelector');
    const deletePresetButton = document.getElementById('deletePresetButton');


    // Riferimenti Modale Anteprima Fullscreen
    const previewModal = document.getElementById('preview-modal');
    const closePreviewModalButton = document.getElementById('preview-modal-close');
    const fullscreenPreviewTable = document.getElementById('fullscreen-preview-table');
    const modalFilterControlsContainer = document.getElementById('modal-filter-controls-container');

    // NUOVI RIFERIMENTI: Preset Manager
    const presetManagerButton = document.getElementById('presetManagerButton');
    const presetManagerModal = document.getElementById('preset-manager-modal');
    const presetManagerClose = document.getElementById('preset-manager-close');
    const presetManagerList = document.getElementById('preset-manager-list');
    const presetManagerDetailsView = document.getElementById('preset-manager-details-view');
    const presetManagerPlaceholder = document.getElementById('preset-manager-placeholder');
    const presetManagerNameInput = document.getElementById('preset-manager-name');
    const presetOriginalImage = document.getElementById('preset-original-image');
    const presetCroppedImage = document.getElementById('preset-cropped-image');
    const presetManagerSaveButton = document.getElementById('preset-manager-save');
    const presetManagerAdjustButton = document.getElementById('preset-manager-adjust');
    const presetManagerDeleteButton = document.getElementById('preset-manager-delete');
    const presetOriginalImageWrapper = document.getElementById('preset-original-image-wrapper');

    // MODIFICA 1: Riferimenti Import/Export Preset
    const exportPresetsButton = document.getElementById('exportPresetsButton');
    const importPresetsInput = document.getElementById('importPresetsInput');

    // Controlli Filtri
    const filterControlsContainer = document.getElementById('filter-controls-container');
    const addFilterButton = document.getElementById('addFilterButton');
    const filterRowsContainer = document.getElementById('filter-rows');
    const categoryFilterContainer = document.getElementById('category-filter-buttons-container');

    // --- Stato Applicazione ---
    let urls = [];
    let currentScreenshots = [];
    let workbook = null;
    let originalSourceData = []; 
    let currentSourceData = []; 
    let currentModalIndex = -1;
    let cropper = null;
    let draggedElement = null;
    let selectedIndices = [];
    let activeFilter = 'all'; 
    let activeCategoryFilter = 'all'; 
    let isGlobalCropActive = false; 
    let visibleScreenshotIndices = []; 
    let presetManagerCropper = null;
    let currentlyEditingPreset = null;

    // --- Funzioni UI ---
    const updateStartButtonState = () => {
        const textContent = textUrlsInput.value.trim();
        const hasTextUrls = textContent.split(/[\n\s,]+/).some(line => line.startsWith('http'));
        const hasExcelUrls = urls.length > 0 && workbook !== null;

        if (hasTextUrls || hasExcelUrls) {
            const count = hasTextUrls ? textContent.split(/[\n\s,]+/).filter(line => line.startsWith('http')).length : urls.length;
            statusDiv.textContent = `${count} URL pronti. Clicca "Avvia".`;
            startButton.disabled = false;
        } else {
            statusDiv.textContent = 'In attesa di un file o di input testuale...';
            startButton.disabled = true;
        }
    };
    
    const refreshScreenshotsView = () => {
    chrome.runtime.sendMessage({ action: 'getScreenshots' }, (response) => {
        if (chrome.runtime.lastError) { console.warn("Errore di comunicazione con background script."); return; }
        if(response && response.screenshots) {
            currentScreenshots = response.screenshots;
            screenshotsContainer.innerHTML = '';
            selectedIndices = []; 

            const screenshotsToDisplay = currentScreenshots
                .map((shot, originalIndex) => ({ ...shot, originalIndex })) 
                .filter(shot => {
                    const filename = shot.filename || '';
                    let mainFilterMatch = false;
                    const isInstagram = filename.includes('instagram.com');
                    const isMetaCore = filename.includes('facebook.com') || filename.includes('meta.com') || filename.includes('fb.me');
                    const isPinterest = filename.includes('pinterest.com');

                    switch (activeFilter) {
                        case 'all': mainFilterMatch = true; break;
                        case 'meta': mainFilterMatch = isMetaCore || isInstagram; break;
                        case 'pinterest': mainFilterMatch = isPinterest; break;
                        case 'other': mainFilterMatch = !isMetaCore && !isInstagram && !isPinterest; break;
                    }

                    if (!mainFilterMatch) return false;

                    let categoryFilterMatch = true;
                    if (activeFilter === 'meta' && activeCategoryFilter !== 'all') {
                        categoryFilterMatch = (shot.category === activeCategoryFilter);
                    }
                    return mainFilterMatch && categoryFilterMatch;
                });
    
            visibleScreenshotIndices = screenshotsToDisplay.map(shot => shot.originalIndex);

            if (screenshotsToDisplay.length === 0) {
                screenshotsContainer.innerHTML = `<p style="width: 100%; text-align: center; color: #888;">Nessuno screenshot corrisponde al filtro '${activeFilter}'.</p>`;
            } else {
                screenshotsToDisplay.forEach((shot) => {
                    const index = shot.originalIndex;
                    const container = document.createElement('div');
                    container.className = 'thumbnail-container';
                    container.dataset.index = index;
                    container.draggable = true;

                    if (shot.filename) {
                        if (shot.filename.includes('instagram.com')) container.classList.add('border-instagram');
                        else if (shot.filename.includes('facebook.com') || shot.filename.includes('meta.com') || shot.filename.includes('fb.me')) container.classList.add('border-meta');
                        else if (shot.filename.includes('pinterest.com')) container.classList.add('border-pinterest');
                        else container.classList.add('border-default');
                    }

                    container.addEventListener('click', () => {
                        if (!shot.isGroup) openModal(index);
                        else alert(`Questo è un gruppo di ${shot.items.length} immagini. Separa il gruppo per modificarle singolarmente.`);
                    });

                    const checkbox = document.createElement('input');
                    checkbox.type = 'checkbox';
                    checkbox.className = 'select-checkbox';
                    checkbox.addEventListener('click', e => e.stopPropagation());
                    checkbox.addEventListener('change', () => {
                        if (checkbox.checked) {
                            selectedIndices.push(index);
                            container.classList.add('selected');
                        } else {
                            selectedIndices = selectedIndices.filter(i => i !== index);
                            container.classList.remove('selected');
                        }
                        updateGroupButtonState();
                    });
                    container.appendChild(checkbox);
        
                    const img = document.createElement('img');
                    img.src = shot.isGroup ? shot.items[0].url : shot.url;
                    img.className = 'thumbnail';
                    img.title = shot.filename;
                    
                    const deleteIcon = document.createElement('span');
                    deleteIcon.className = 'delete-icon';
                    deleteIcon.innerHTML = '&times;';
                    deleteIcon.title = "Elimina";
                    deleteIcon.addEventListener('click', (e) => {
                        e.stopPropagation();
                        deleteScreenshot(index);
                    });
                    
                    container.appendChild(img);
                    container.appendChild(deleteIcon);

                    if (shot.isGroup) {
                        const groupBadge = document.createElement('div');
                        groupBadge.className = 'group-badge';
                        groupBadge.textContent = `${shot.items.length} immagini`;
                        container.appendChild(groupBadge);

                        const ungroupIcon = document.createElement('span');
                        ungroupIcon.className = 'ungroup-icon';
                        ungroupIcon.innerHTML = '&#x2795;'; 
                        ungroupIcon.title = "Separa Gruppo";
                        ungroupIcon.addEventListener('click', (e) => {
                            e.stopPropagation();
                            ungroupScreenshots(index);
                        });
                        container.appendChild(ungroupIcon);
                    }
                    screenshotsContainer.appendChild(container);
                });
            }
                updateActionButtonsState();
                updateGroupButtonState();
                renderCropLog();
            }
        });
    };

    const updateActionButtonsState = () => {
        const hasScreenshots = currentScreenshots.length > 0;
        downloadAllButton.disabled = !hasScreenshots;
        generatePptButton.disabled = !hasScreenshots;
        clearButton.disabled = !hasScreenshots;
    };
    
    const updateGroupButtonState = () => {
        groupButton.disabled = selectedIndices.length < 2;
    };

    const renderSourcePreview = (highlightedColIndex = -1) => {
        sheetPreviewTable.innerHTML = '';
        if (currentSourceData.length === 0) {
            sheetPreviewContainer.style.display = 'none';
            fullscreenPreviewButton.style.display = 'none';
            return;
        }
        const PREVIEW_ROW_LIMIT = 30;
        const dataToShow = currentSourceData.slice(0, PREVIEW_ROW_LIMIT);
        const headerData = originalSourceData[0] || [];
        const thead = sheetPreviewTable.createTHead();
        const tbody = sheetPreviewTable.createTBody();

        const headerRow = document.createElement('tr');
        headerData.forEach((cellData, colIndex) => {
            const cell = document.createElement('th');
            cell.textContent = cellData !== null && cellData !== undefined ? cellData : '';
             if (colIndex === highlightedColIndex) {
                cell.className = 'highlighted-column';
            }
            headerRow.appendChild(cell);
        });
        thead.appendChild(headerRow);

        dataToShow.slice(1).forEach(rowData => {
            const row = document.createElement('tr');
            rowData.forEach((cellData, colIndex) => {
                const cell = document.createElement('td');
                cell.textContent = cellData !== null && cellData !== undefined ? cellData : '';
                if (colIndex === highlightedColIndex) {
                    cell.className = 'highlighted-column';
                }
                row.appendChild(cell);
            });
            tbody.appendChild(row);
        });

        sheetPreviewContainer.style.display = 'block';
        fullscreenPreviewButton.style.display = 'inline-block';
    };

    const updateModalContent = (newIndex) => {
        if (cropper) {
            cropper.destroy();
            cropper = null;
            cropButton.style.display = 'inline-flex';
            globalCropButton.style.display = 'inline-flex';
            saveCropButton.style.display = 'none';
            saveCropButton.classList.remove('save-global');
            isGlobalCropActive = false;
        }

        currentModalIndex = newIndex;
        modalImg.src = currentScreenshots[newIndex].url;

        const navigationPossible = visibleScreenshotIndices.length > 1;
        prevModalButton.style.display = navigationPossible ? 'inline-flex' : 'none';
        nextModalButton.style.display = navigationPossible ? 'inline-flex' : 'none';
    };

    const navigateToNext = () => {
        if (visibleScreenshotIndices.length <= 1) return;
        const currentIndexInVisible = visibleScreenshotIndices.indexOf(currentModalIndex);
        const nextIndexInVisible = (currentIndexInVisible + 1) % visibleScreenshotIndices.length;
        const newOriginalIndex = visibleScreenshotIndices[nextIndexInVisible];
        updateModalContent(newOriginalIndex);
    };

    const navigateToPrev = () => {
        if (visibleScreenshotIndices.length <= 1) return;
        const currentIndexInVisible = visibleScreenshotIndices.indexOf(currentModalIndex);
        const nextIndexInVisible = (currentIndexInVisible - 1 + visibleScreenshotIndices.length) % visibleScreenshotIndices.length;
        const newOriginalIndex = visibleScreenshotIndices[nextIndexInVisible];
        updateModalContent(newOriginalIndex);
    };

    const handleKeyDown = (event) => {
        if (modal.style.display !== 'flex') return;
        if (event.key === 'ArrowRight') navigateToNext();
        else if (event.key === 'ArrowLeft') navigateToPrev();
    };
    
    const parseUrlsFromSource = () => {
        if (!workbook) return;
        const colIndex = parseInt(columnSelector.value, 10);
        
        if (isNaN(colIndex)) {
            urls = [];
        } else {
            urls = currentSourceData
                .slice(1) 
                .map(row => row[colIndex])
                .filter(cell => typeof cell === 'string' && (cell.startsWith('http://') || cell.startsWith('https://')));
        }
        updateStartButtonState();
    };

    const updateColumnSelector = () => {
        const firstRow = originalSourceData[0] || [];
        columnSelector.innerHTML = '';
        firstRow.forEach((header, index) => {
            const option = document.createElement('option');
            option.value = index;
            option.textContent = `Colonna ${XLSX.utils.encode_col(index)}` + (header ? `: ${header}` : '');
            columnSelector.appendChild(option);
        });
    };

    const loadDataFromSource = () => {
        if (!workbook) return;
        const selectedValue = sourceSelector.value;
        if (!selectedValue) {
            originalSourceData = [];
            return;
        }

        const [type, sheetName, tableName] = selectedValue.split('|');
        const worksheet = workbook.Sheets[sheetName];

        if (type === 'sheet') {
            originalSourceData = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: "" });
        } else if (type === 'table') {
            const table = (worksheet['!table' + 's'] || []).find(t => t.name === tableName);
            if (table) {
                originalSourceData = XLSX.utils.sheet_to_json(worksheet, { header: 1, range: table.ref, defval: "" });
            } else {
                originalSourceData = [];
            }
        }
    };

    const populateSourceSelector = () => {
        sourceSelector.innerHTML = '';
        if (!workbook) return;

        workbook.SheetNames.forEach(sheetName => {
            const worksheet = workbook.Sheets[sheetName];
            const sheetOption = document.createElement('option');
            sheetOption.value = `sheet|${sheetName}`;
            sheetOption.textContent = `Foglio: ${sheetName}`;
            sourceSelector.appendChild(sheetOption);
            
            const tables = worksheet['!table' + 's'] || [];
            tables.forEach(table => {
                const tableOption = document.createElement('option');
                tableOption.value = `table|${sheetName}|${table.name}`;
                tableOption.textContent = `  Tbl: ${table.name} (in ${sheetName})`;
                sourceSelector.appendChild(tableOption);
            });
        });
        resetAndLoadSource();
    };

    const resetAndLoadSource = () => {
        loadDataFromSource();
        updateColumnSelector();
        filterRowsContainer.innerHTML = '';
        applyAndRenderFilters();
    };

    fileInput.addEventListener('change', (event) => {
        const file = event.target.files[0]; if (!file) return; textUrlsInput.value = ''; statusDiv.textContent = 'Leggendo il file Excel...'; const reader = new FileReader(); reader.onload = (e) => { try { workbook = XLSX.read(new Uint8Array(e.target.result), { type: 'array' }); excelOptionsBox.style.display = 'block'; sheetPreviewContainer.style.display = 'block'; populateSourceSelector(); } catch (err) { statusDiv.textContent = 'Errore nella lettura del file Excel.'; startButton.disabled = true; workbook = null; excelOptionsBox.style.display = 'none'; sheetPreviewContainer.style.display = 'none'; console.error(err); } }; reader.readAsArrayBuffer(file);
    });
    
    sourceSelector.addEventListener('change', resetAndLoadSource);
    columnSelector.addEventListener('change', () => {
        parseUrlsFromSource();
        renderSourcePreview(parseInt(columnSelector.value, 10));
    });

    textUrlsInput.addEventListener('input', () => {
        fileInput.value = '';
        workbook = null;
        urls = [];
        originalSourceData = [];
        currentSourceData = [];
        excelOptionsBox.style.display = 'none';
        sheetPreviewContainer.style.display = 'none';
        updateStartButtonState();
    });

    const applyAndRenderFilters = () => {
        const activeFilters = {};
        const filterRows = filterRowsContainer.querySelectorAll('.filter-row');

        filterRows.forEach(row => {
            const colIndex = row.querySelector('.filter-column-select').value;
            if (colIndex) {
                const selectedValues = [];
                row.querySelectorAll('.filter-value-checkbox:checked').forEach(checkbox => {
                    selectedValues.push(checkbox.value);
                });
                if (selectedValues.length > 0) {
                    activeFilters[colIndex] = selectedValues;
                }
            }
        });

        if (Object.keys(activeFilters).length === 0) {
            currentSourceData = [...originalSourceData];
        } else {
            const header = originalSourceData[0];
            let filteredRows = originalSourceData.slice(1).filter(row => {
                return Object.entries(activeFilters).every(([colIndex, values]) => {
                    return values.includes(String(row[colIndex]));
                });
            });
            currentSourceData = [header, ...filteredRows];
        }

        renderSourcePreview(parseInt(columnSelector.value, 10));
        if (previewModal.style.display === 'block') {
            renderFullscreenPreviewTable();
        }
        parseUrlsFromSource();
    };
    
    const createFilterRow = (parentContainer) => {
        const row = document.createElement('div');
        row.className = 'filter-row';

        const colSelect = document.createElement('select');
        colSelect.className = 'filter-column-select';
        colSelect.innerHTML = '<option value="">-- Seleziona Colonna --</option>';
        (originalSourceData[0] || []).forEach((header, index) => {
            const option = document.createElement('option');
            option.value = index;
            option.textContent = header || `Colonna ${index + 1}`;
            colSelect.appendChild(option);
        });

        const valuesDiv = document.createElement('div');
        valuesDiv.className = 'filter-values';
        valuesDiv.textContent = 'Seleziona una colonna per vedere i valori';

        const removeBtn = document.createElement('button');
        removeBtn.className = 'filter-remove-btn';
        removeBtn.textContent = 'Rimuovi';
        removeBtn.onclick = () => {
            row.remove();
            applyAndRenderFilters();
        };

        colSelect.onchange = () => {
            const colIndex = parseInt(colSelect.value, 10);
            valuesDiv.innerHTML = '';
            if (isNaN(colIndex)) {
                valuesDiv.textContent = 'Seleziona una colonna';
                return;
            }

            const uniqueValues = [...new Set(originalSourceData.slice(1).map(row => row[colIndex]))]
                                .filter(val => val !== null && val !== undefined && String(val).trim() !== '')
                                .sort();
            
            uniqueValues.forEach(value => {
                const label = document.createElement('label');
                const checkbox = document.createElement('input');
                checkbox.type = 'checkbox';
                checkbox.className = 'filter-value-checkbox';
                checkbox.value = value;
                checkbox.onchange = () => applyAndRenderFilters();
                
                label.appendChild(checkbox);
                label.appendChild(document.createTextNode(` ${value}`));
                valuesDiv.appendChild(label);
            });
            applyAndRenderFilters();
        };

        row.appendChild(colSelect);
        row.appendChild(valuesDiv);
        row.appendChild(removeBtn);
        parentContainer.appendChild(row);
    };

    addFilterButton.addEventListener('click', () => createFilterRow(filterRowsContainer));

    const renderFullscreenPreviewTable = () => {
        fullscreenPreviewTable.innerHTML = '';
        if (currentSourceData.length === 0) return;

        const highlightedColIndex = parseInt(columnSelector.value, 10);
        const headerData = originalSourceData[0] || [];
        const thead = fullscreenPreviewTable.createTHead();
        const tbody = fullscreenPreviewTable.createTBody();

        const headerRow = document.createElement('tr');
        headerData.forEach((cellData, colIndex) => {
            const cell = document.createElement('th');
            cell.textContent = cellData !== null && cellData !== undefined ? cellData : '';
            if (colIndex === highlightedColIndex) cell.className = 'highlighted-column';
            headerRow.appendChild(cell);
        });
        thead.appendChild(headerRow);

        currentSourceData.slice(1).forEach(rowData => {
            const row = document.createElement('tr');
            rowData.forEach((cellData, colIndex) => {
                const cell = document.createElement('td');
                cell.textContent = cellData !== null && cellData !== undefined ? cellData : '';
                if (colIndex === highlightedColIndex) cell.className = 'highlighted-column';
                row.appendChild(cell);
            });
            tbody.appendChild(row);
        });
    }

    const openFullscreenPreview = () => {
        renderFullscreenPreviewTable();
        previewModal.style.display = 'block';
    };

    const closeFullscreenPreview = () => {
        previewModal.style.display = 'none';
        applyAndRenderFilters();
    };

    fullscreenPreviewButton.addEventListener('click', openFullscreenPreview);
    closePreviewModalButton.addEventListener('click', closeFullscreenPreview);
    previewModal.addEventListener('click', (e) => { if (e.target === previewModal) closeFullscreenPreview(); });

    const openModal = (index) => {
        populatePresetsDropdown();
        updateModalContent(index);
        modal.style.display = 'flex';
        document.addEventListener('keydown', handleKeyDown);
    };

    const closeModal = () => {
        if (modal.style.display === 'flex') {
            modal.style.display = 'none';
            document.removeEventListener('keydown', handleKeyDown);

            if (cropper) {
                cropper.destroy();
                cropper = null;
            }
            isGlobalCropActive = false; 
            cropButton.style.display = 'inline-flex';
            globalCropButton.style.display = 'inline-flex';
            saveCropButton.style.display = 'none';
            saveCropButton.classList.remove('save-global');
            saveAsPresetButton.style.display = 'none';
            cropPresetSelector.value = "";
        }
    };
    
    const deleteScreenshot = (index) => {
        const item = currentScreenshots[index];
        const message = item.isGroup
            ? `Sei sicuro di voler eliminare questo gruppo di ${item.items.length} immagini?`
            : `Sei sicuro di voler eliminare lo screenshot "${item.filename}"?`;

        if (confirm(message)) {
            currentScreenshots.splice(index, 1);
            chrome.runtime.sendMessage({ action: 'updateScreenshots', screenshots: currentScreenshots }, refreshScreenshotsView);
            if (modal.style.display === 'flex' && currentModalIndex === index) {
                closeModal();
            }
        }
    };
    
    const initCropper = () => {
        if (cropper) { cropper.destroy(); }
        cropper = new CropCanvas(modalImg, { aspectRatio: null, minWidth: 50, minHeight: 50 });
        cropButton.style.display = 'none';
        globalCropButton.style.display = 'none';
        saveCropButton.style.display = 'inline-flex';
        saveAsPresetButton.style.display = 'inline-flex';
    };

    const initGlobalCropper = () => {
        isGlobalCropActive = true;
        initCropper();
        saveCropButton.classList.add('save-global');
    };

    const getDomainFromFilename = (filename) => {
        if (!filename) return null;
        const match = filename.match(/screenshot-([a-z0-9.-]+)-\d+/);
        return match ? match[1] : null;
    };

    async function applyCropToImage(dataUrl, relativeRect) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');
                
                const cropX = img.naturalWidth * relativeRect.x;
                const cropY = img.naturalHeight * relativeRect.y;
                const cropWidth = img.naturalWidth * relativeRect.width;
                const cropHeight = img.naturalHeight * relativeRect.height;

                canvas.width = cropWidth;
                canvas.height = cropHeight;

                ctx.drawImage(img, cropX, cropY, cropWidth, cropHeight, 0, 0, cropWidth, cropHeight);
                resolve(canvas.toDataURL('image/png'));
            };
            img.onerror = reject;
            img.src = dataUrl;
        });
    }

    const saveCrop = async () => {
        if (!cropper) return;

        if (isGlobalCropActive) {
            statusDiv.textContent = 'Applicando ritaglio globale...';
            const sourceScreenshot = currentScreenshots[currentModalIndex];
            const sourceDomain = getDomainFromFilename(sourceScreenshot.filename);
            const sourceCategory = sourceScreenshot.category;

            const relativeCropRect = {
                x: cropper.cropArea.x / cropper.canvas.width,
                y: cropper.cropArea.y / cropper.canvas.height,
                width: cropper.cropArea.width / cropper.canvas.width,
                height: cropper.cropArea.height / cropper.canvas.height
            };

                    const cropLogEntry = {
            data: Date.now(),
            dominio: sourceDomain,
            sottocategoria: sourceCategory || null,
            nomePreset: cropPresetSelector.value || null,
            rect: relativeCropRect
        };
        logCropAction(cropLogEntry);
        renderCropLog();
        
        let applyCount = 0;
        const promises = currentScreenshots.map(async (shot, index) => {
            let match = false;
            const shotDomain = getDomainFromFilename(shot.filename);

            if (activeFilter === 'all') {
                // Se il filtro è "Tutti", il ritaglio si applica a tutte le immagini.
                match = true;
            } else if (activeFilter === 'meta' && activeCategoryFilter === 'all') {
                // Caso speciale: se il filtro è "Meta" e "Tutte le Categorie", applica a tutto il gruppo Meta.
                const filename = shot.filename || '';
                const isInstagram = filename.includes('instagram.com');
                const isMetaCore = filename.includes('facebook.com') || filename.includes('meta.com') || filename.includes('fb.me');
                match = isInstagram || isMetaCore;
            } else {
                // --- Logica di abbinamento generale (funziona per "Pinterest", "Altro", e sottocategorie Meta) ---
                if (sourceCategory) {
                    // Se l'immagine sorgente ha una categoria specifica (es. "Instagram Reels"), abbina per categoria.
                    match = (shot.category === sourceCategory);
                } else {
                    // Altrimenti (es. Pinterest, siti generici), abbina per dominio.
                    match = (shotDomain === sourceDomain);
                }
            }

            if (match && !shot.isGroup) {
                try {
                    const newUrl = await applyCropToImage(shot.url, relativeCropRect);
                    currentScreenshots[index].url = newUrl;
                    applyCount++;
                } catch (error) {
                    console.error(`Errore nell'applicare il ritaglio globale all'immagine ${index}:`, error);
                }
            }
        });

        await Promise.all(promises);
            
            let statusMessage;
            if (activeFilter === 'all') {
                statusMessage = `Ritaglio globale applicato a ${applyCount} immagini.`;
            } else if (activeFilter === 'meta' && activeCategoryFilter === 'all') {
                statusMessage = `Ritaglio globale applicato a ${applyCount} immagini della macrocategoria "Meta".`;
            } else if (sourceCategory) {
                statusMessage = `Ritaglio globale applicato a ${applyCount} immagini della categoria "${sourceCategory}".`;
            } else {
                statusMessage = `Ritaglio globale applicato a ${applyCount} immagini dal sito "${sourceDomain}".`;
            }
            statusDiv.textContent = statusMessage;

        } else {
            const croppedCanvas = cropper.getCroppedCanvas();
            if (croppedCanvas) {
                const screenshot = currentScreenshots[currentModalIndex];
                if (!screenshot.originalDimensions) {
                    screenshot.originalDimensions = `${modalImg.naturalWidth}x${modalImg.naturalHeight}`;
                }
                screenshot.croppedDimensions = `${croppedCanvas.width}x${croppedCanvas.height}`;
                screenshot.url = croppedCanvas.toDataURL('image/png');
            }
        }
        
        chrome.runtime.sendMessage({ action: 'updateScreenshots', screenshots: currentScreenshots }, refreshScreenshotsView);
        closeModal();
    };

    // --- INIZIO NUOVA SEZIONE: GESTIONE PRESET DI RITAGLIO ---

    const PRESETS_STORAGE_KEY = 'cropPresets';

    const populatePresetsDropdown = () => {
        const presets = JSON.parse(localStorage.getItem(PRESETS_STORAGE_KEY)) || [];
        cropPresetSelector.innerHTML = '<option value="">-- Applica Preset --</option>';
        presets.forEach(preset => {
            const option = document.createElement('option');
            option.value = preset.name;
            option.textContent = preset.name;
            cropPresetSelector.appendChild(option);
        });
    };

    const saveCurrentCropAsPreset = () => {
        if (!cropper) {
            alert("Definisci prima un'area di ritaglio!");
            return;
        }

        const presetName = prompt("Inserisci un nome per questo preset di ritaglio:", "");
        if (!presetName || presetName.trim() === "") {
            return;
        }

        const originalImageUrl = modalImg.src; // Cattura l'URL dell'immagine che si sta ritagliando

        const relativeCropRect = {
            x: cropper.cropArea.x / cropper.canvas.width,
            y: cropper.cropArea.y / cropper.canvas.height,
            width: cropper.cropArea.width / cropper.canvas.width,
            height: cropper.cropArea.height / cropper.canvas.height
        };

        let presets = JSON.parse(localStorage.getItem(PRESETS_STORAGE_KEY)) || [];
        
        const existingIndex = presets.findIndex(p => p.name === presetName);
        if (existingIndex > -1) {
            if (!confirm(`Un preset chiamato "${presetName}" esiste già. Vuoi sovrascriverlo?`)) {
                return;
            }
            presets[existingIndex].rect = relativeCropRect;
            presets[existingIndex].imageUrl = originalImageUrl; // Aggiorna anche l'immagine quando sovrascrivi
        } else {
            presets.push({ name: presetName, rect: relativeCropRect, imageUrl: originalImageUrl });
        }

        localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets));
        alert(`Preset "${presetName}" salvato!`);
        populatePresetsDropdown();
        cropPresetSelector.value = presetName;
    };

    const applySelectedPreset = async () => {
        const presetName = cropPresetSelector.value;

        // Gestisce la visibilità del pulsante di eliminazione
        if (presetName) {
            deletePresetButton.style.display = 'inline-flex';
        } else {
            deletePresetButton.style.display = 'none';
        }

        if (!presetName) return;

        const presets = JSON.parse(localStorage.getItem(PRESETS_STORAGE_KEY)) || [];
        const preset = presets.find(p => p.name === presetName);

        if (!preset) {
            cropPresetSelector.value = ""; // Resetta se il preset non viene trovato
            return;
        }
        
        if (!confirm(`Sei sicuro di voler applicare il preset '${presetName}' a tutte le immagini corrispondenti (per sito o per categoria)? L'operazione è irreversibile.`)) {
            cropPresetSelector.value = ""; // Resetta il dropdown se l'utente annulla
            deletePresetButton.style.display = 'none';
            return;
        }

        statusDiv.textContent = `Applicando il preset globale '${presetName}'...`;
        
        const sourceScreenshot = currentScreenshots[currentModalIndex];
        const sourceDomain = getDomainFromFilename(sourceScreenshot.filename);
        const sourceCategory = sourceScreenshot.category;

        const relativeCropRect = preset.rect; // Usa le coordinate relative direttamente dal preset

        const cropLogEntry = {
            data: Date.now(),
            dominio: sourceDomain,
            sottocategoria: sourceCategory || null,
            nomePreset: presetName,
            rect: relativeCropRect
        };
        logCropAction(cropLogEntry);
        renderCropLog();
        
            let applyCount = 0;
    const promises = currentScreenshots.map(async (shot, index) => {
        let match = false;
        const shotDomain = getDomainFromFilename(shot.filename);

        if (activeFilter === 'all') {
            // Se il filtro è "Tutti", il preset si applica a tutte le immagini.
            match = true;
        } else if (activeFilter === 'meta' && activeCategoryFilter === 'all') {
            // Caso speciale: se il filtro è "Meta" e "Tutte le Categorie", applica a tutto il gruppo Meta.
            const filename = shot.filename || '';
            const isInstagram = filename.includes('instagram.com');
            const isMetaCore = filename.includes('facebook.com') || filename.includes('meta.com') || filename.includes('fb.me');
            match = isInstagram || isMetaCore;
        } else {
            // --- Logica di abbinamento generale (funziona per "Pinterest", "Altro", e sottocategorie Meta) ---
            if (sourceCategory) {
                // Se l'immagine sorgente ha una categoria specifica (es. "Instagram Reels"), abbina per categoria.
                match = (shot.category === sourceCategory);
            } else {
                // Altrimenti (es. Pinterest, siti generici), abbina per dominio.
                match = (shotDomain === sourceDomain);
            }
        }

        if (match && !shot.isGroup) {
            try {
                const newUrl = await applyCropToImage(shot.url, relativeCropRect);
                currentScreenshots[index].url = newUrl;
                applyCount++;
            } catch (error) {
                console.error(`Errore nell'applicare il preset globale all'immagine ${index}:`, error);
            }
        }
    });

        await Promise.all(promises);
        
        let statusMessage;
        if (activeFilter === 'all') {
            statusMessage = `Preset '${presetName}' applicato a ${applyCount} immagini.`;
        } else if (activeFilter === 'meta' && activeCategoryFilter === 'all') {
            statusMessage = `Preset '${presetName}' applicato a ${applyCount} immagini della macrocategoria "Meta".`;
        } else if (sourceCategory) {
            statusMessage = `Preset '${presetName}' applicato a ${applyCount} immagini della categoria "${sourceCategory}".`;
        } else {
            statusMessage = `Preset '${presetName}' applicato a ${applyCount} immagini dal sito "${sourceDomain}".`;
        }
        statusDiv.textContent = statusMessage;
        
        chrome.runtime.sendMessage({ action: 'updateScreenshots', screenshots: currentScreenshots }, refreshScreenshotsView);
        closeModal();
    };

    const deleteSelectedPreset = () => {
        const presetName = cropPresetSelector.value;
        if (!presetName) {
            alert("Seleziona un preset da eliminare.");
            return;
        }

        if (confirm(`Sei sicuro di voler eliminare il preset "${presetName}"?`)) {
            let presets = JSON.parse(localStorage.getItem(PRESETS_STORAGE_KEY)) || [];
            presets = presets.filter(p => p.name !== presetName);
            localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets));
            populatePresetsDropdown();
            alert(`Preset "${presetName}" eliminato.`);
        }
    };

    const exportPresets = () => {
        try {
            const presets = localStorage.getItem(PRESETS_STORAGE_KEY);
            if (!presets || presets === '[]') {
                alert("Nessun preset da esportare.");
                return;
            }

            const blob = new Blob([presets], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'havas-capture-presets.json';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            statusDiv.textContent = "Preset esportati con successo.";
        } catch (error) {
            console.error("Errore durante l'esportazione dei preset:", error);
            alert("Si è verificato un errore durante l'esportazione dei preset.");
        }
    };

    const importPresets = (event) => {
        const file = event.target.files[0];
        if (!file) {
            return;
        }

        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const importedPresets = JSON.parse(e.target.result);

                // Validazione del file importato
                if (!Array.isArray(importedPresets) || !importedPresets.every(p => p.name && p.rect && typeof p.rect.x === 'number' && typeof p.rect.y === 'number' && typeof p.rect.width === 'number' && typeof p.rect.height === 'number')) {
                    throw new Error("Il file non contiene preset validi o ha un formato errato.");
                }

                if (confirm(`Trovati ${importedPresets.length} preset. Vuoi SOVRASCRIVERE tutti i preset attuali con quelli importati? L'operazione non è reversibile.`)) {
                    localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(importedPresets));
                    populatePresetsDropdown();
                    alert("Preset importati con successo!");
                    statusDiv.textContent = `${importedPresets.length} preset importati correttamente.`;
                }
            } catch (error) {
                console.error("Errore durante l'importazione dei preset:", error);
                alert(`Errore nell'importazione: ${error.message}`);
            } finally {
                // Resetta l'input per permettere di ricaricare lo stesso file
                importPresetsInput.value = '';
            }
        };
        reader.readAsText(file);
    };

    // --- FINE SEZIONE PRESET ---


    // --- INIZIO NUOVA SEZIONE: GESTIONE LOG AZIONI DI RITAGLIO ---

    const CROP_LOG_STORAGE_KEY = 'cropLogHistory';
    const MAX_LOG_ENTRIES = 100;

    function logCropAction(cropAction) {
        try {
            let log = JSON.parse(localStorage.getItem(CROP_LOG_STORAGE_KEY)) || [];
            log.unshift(cropAction);
            if (log.length > MAX_LOG_ENTRIES) {
                log = log.slice(0, MAX_LOG_ENTRIES);
            }
            localStorage.setItem(CROP_LOG_STORAGE_KEY, JSON.stringify(log));
        } catch (error) {
            console.error("Errore durante il salvattagio del log di ritaglio:", error);
        }
    }

    function renderCropLog() {
        const container = document.getElementById('crop-log-container');
        const log = JSON.parse(localStorage.getItem(CROP_LOG_STORAGE_KEY)) || [];

        if (log.length === 0) {
            container.innerHTML = '<p style="text-align: center; color: #888;">Nessuna azione di ritaglio globale registrata.</p>';
            return;
        }

        let html = '';
        log.forEach(entry => {
            const timestamp = new Date(entry.data).toLocaleString('it-IT');
            const rectString = `x:${entry.rect.x.toFixed(2)}, y:${entry.rect.y.toFixed(2)}, w:${entry.rect.width.toFixed(2)}, h:${entry.rect.height.toFixed(2)}`;

            html += `
                <div class="log-entry">
                    <div class="log-header">
                        <span>${entry.nomePreset || 'Ritaglio Manuale Globale'}</span>
                        <span style="color: #888; font-weight: normal;">${timestamp}</span>
                    </div>
                    <div class="log-details">
                        <span class="label">Target:</span> 
                        ${entry.dominio} 
                        ${entry.sottocategoria ? `> ${entry.sottocategoria}` : ''}
                    </div>
                    <div class="log-details">
                        <span class="label">Rect:</span> ${rectString}
                    </div>
                </div>
            `;
        });
        container.innerHTML = html;
    }

    // --- FINE NUOVA SEZIONE ---

    closeModalButton.addEventListener('click', closeModal);
    cropButton.addEventListener('click', initCropper);
    globalCropButton.addEventListener('click', initGlobalCropper);
    saveCropButton.addEventListener('click', saveCrop);
    deleteModalButton.addEventListener('click', () => deleteScreenshot(currentModalIndex));
    modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
    prevModalButton.addEventListener('click', navigateToPrev);
    nextModalButton.addEventListener('click', navigateToNext);
    // Collega eventi per la gestione dei preset
    saveAsPresetButton.addEventListener('click', saveCurrentCropAsPreset);
    cropPresetSelector.addEventListener('change', applySelectedPreset);
    deletePresetButton.addEventListener('click', deleteSelectedPreset);
    
    groupButton.addEventListener('click', () => {
        if (selectedIndices.length < 2) return;
        selectedIndices.sort((a, b) => a - b);
        const itemsToGroup = selectedIndices.map(index => currentScreenshots[index]);
        const newGroup = { isGroup: true, items: itemsToGroup, filename: `comparison-${Date.now()}.png` };
        const newScreenshots = currentScreenshots.filter((_, index) => !selectedIndices.includes(index));
        let insertPos = selectedIndices[0];
        selectedIndices.forEach(idx => { if (idx < selectedIndices[0]) insertPos--; });
        newScreenshots.splice(insertPos, 0, newGroup);
        currentScreenshots = newScreenshots;
        chrome.runtime.sendMessage({ action: 'updateScreenshots', screenshots: currentScreenshots }, refreshScreenshotsView);
    });

    const ungroupScreenshots = (index) => {
        const group = currentScreenshots[index];
        if (!group.isGroup) return;
        currentScreenshots.splice(index, 1, ...group.items);
        chrome.runtime.sendMessage({ action: 'updateScreenshots', screenshots: currentScreenshots }, refreshScreenshotsView);
    };

    screenshotsContainer.addEventListener('dragstart', (e) => {
        draggedElement = e.target.closest('.thumbnail-container');
        if (draggedElement) setTimeout(() => draggedElement.classList.add('dragging'), 0);
    });
    screenshotsContainer.addEventListener('dragend', () => {
        if (draggedElement) {
            draggedElement.classList.remove('dragging');
            draggedElement = null;
        }
    });
    screenshotsContainer.addEventListener('dragover', (e) => {
        e.preventDefault();
        const afterElement = getDragAfterElement(screenshotsContainer, e.clientY);
        const dragging = document.querySelector('.dragging');
        if (dragging) {
            if (afterElement == null) screenshotsContainer.appendChild(dragging);
            else screenshotsContainer.insertBefore(dragging, afterElement);
        }
    });
    screenshotsContainer.addEventListener('drop', (e) => {
        e.preventDefault();
        if (!draggedElement) return;
        const allElements = [...screenshotsContainer.querySelectorAll('.thumbnail-container')];
        const startIndex = parseInt(draggedElement.dataset.index, 10);
        const endIndex = allElements.indexOf(draggedElement);
        const [removed] = currentScreenshots.splice(startIndex, 1);
        currentScreenshots.splice(endIndex, 0, removed);
        chrome.runtime.sendMessage({ action: 'updateScreenshots', screenshots: currentScreenshots }, refreshScreenshotsView);
    });
    function getDragAfterElement(container, y) {
        const draggableElements = [...container.querySelectorAll('.thumbnail-container:not(.dragging)')];
        return draggableElements.reduce((closest, child) => {
            const box = child.getBoundingClientRect();
            const offset = y - box.top - box.height / 2;
            if (offset < 0 && offset > closest.offset) return { offset: offset, element: child };
            else return closest;
        }, { offset: Number.NEGATIVE_INFINITY }).element;
    }
    
    startButton.addEventListener('click', () => {
        let urlsToProcess = [];
        const textContent = textUrlsInput.value.trim();
        if (textContent) {
            urlsToProcess = textContent.split(/[\n\s,]+/).filter(line => line.startsWith('http'));
        } else if (workbook && urls.length > 0) {
            urlsToProcess = urls;
        }
        if (urlsToProcess.length > 0) {
            const options = { 
                removePopups: removePopupsCheckbox.checked, 
                enableZoom: enableZoomCheckbox.checked,
                initialDelay: parseInt(initialDelayInput.value, 10) || 2000,
                screenshotDelay: parseInt(screenshotDelayInput.value, 10) * 1000 || 2000,
                carouselSwipeDelay: parseFloat(carouselSwipeDelayInput.value) * 1000 || 1000,
                captureCarousel: captureCarouselCheckbox.checked, 
                maxCarouselSlides: parseInt(maxCarouselSlidesInput.value, 10) || 5
            };
            chrome.runtime.sendMessage({ action: 'startProcessing', urls: urlsToProcess, options: options });
            startButton.disabled = true;
            fileInput.disabled = true;
            textUrlsInput.disabled = true;
            clearButton.disabled = true;
        } else {
            statusDiv.textContent = 'Nessun URL da processare. Carica un file o incolla dei link.';
        }
    });
    clearButton.addEventListener('click', () => {
        if (confirm('Sei sicuro di voler cancellare tutti gli screenshot catturati?')) {
            chrome.runtime.sendMessage({ action: 'clearScreenshots' }, () => {
                refreshScreenshotsView();
                statusDiv.textContent = 'Sessione pulita.';
            });
        }
    });

    downloadAllButton.addEventListener('click', async () => { if (currentScreenshots.length === 0) return; statusDiv.textContent = 'Creazione del file ZIP...'; const zip = new JSZip(); currentScreenshots.forEach(shot => { const base64Data = shot.url.split(',')[1]; zip.file(shot.filename, base64Data, { base64: true }); }); const content = await zip.generateAsync({ type: 'blob' }); const downloadUrl = URL.createObjectURL(content); chrome.downloads.download({ url: downloadUrl, filename: 'screenshots.zip', saveAs: true }).then(() => { URL.revokeObjectURL(downloadUrl); statusDiv.textContent = 'File ZIP scaricato!'; }); });
    generatePptButton.addEventListener('click', async () => { if (currentScreenshots.length === 0) return; statusDiv.textContent = 'Creazione della presentazione PowerPoint...'; const selectedLayout = document.querySelector('input[name="ppt-layout"]:checked').value; try { const pptx = new PptxGenJS(); pptx.author = 'Excel Tab Opener & Scraper'; pptx.company = 'Chrome Extension'; pptx.title = 'Screenshots Presentation'; pptx.subject = 'Raccolta di screenshot automatici'; const titleSlide = pptx.addSlide(); titleSlide.addText('Screenshots Presentation', { x: 1, y: 1, w: 8, h: 1.5, fontSize: 36, bold: true, align: 'center', color: 'C00000' }); titleSlide.addText(`${currentScreenshots.length} screenshot/gruppi catturati`, { x: 1, y: 2.5, w: 8, h: 1, fontSize: 18, align: 'center', color: '7F7F7F' }); titleSlide.addText(`Generato il ${new Date().toLocaleDateString('it-IT')}`, { x: 1, y: 3.5, w: 8, h: 0.5, fontSize: 14, align: 'center', color: 'A6A6A6' }); // MODIFICA 1c: Aggiornamento del ciclo per supportare la creazione asincrona delle slide
for (let i = 0; i < currentScreenshots.length; i++) {
    const item = currentScreenshots[i];
    statusDiv.textContent = `Aggiungendo slide ${i + 1}/${currentScreenshots.length}...`;
    if (item.isGroup) {
        createComparisonSlide(pptx, item, i);
    } else {
        await createSingleImageSlide(pptx, item, i, selectedLayout);
    }
} const filename = `screenshots-presentation-${new Date().toISOString().slice(0, 10)}.pptx`; await pptx.writeFile({ fileName: filename }); statusDiv.textContent = 'Presentazione PowerPoint generata con successo!'; } catch (error) { console.error('Errore durante la generazione del PPT:', error); statusDiv.textContent = 'Errore durante la generazione del PPT: ' + error.message; statusDiv.style.color = 'red'; } });
    
    // MODIFICA 1d: Sostituzione della funzione per renderla asincrona e aggiungere il layout "center"
// MODIFICA 1b (AGGIORNATA): Sostituzione della funzione per gestire il layout "fit-center"
async function createSingleImageSlide(pptx, screenshot, index, layout) {
    const slide = pptx.addSlide();
    const title = screenshot.category ? screenshot.category : `Screenshot ${index + 1}`;
    
    switch (layout) {
        case 'fit':
            slide.addImage({ data: screenshot.url, x: 0, y: 0, w: '100%', h: '100%', sizing: { type: 'contain', bkgd: true } });
            break;
        case 'title-top':
            slide.addText(title, { x: 0.5, y: 0.7, w: 9, h: 0.3, fontSize: 10, align: 'center', color: '363636', bold: true });
            slide.addImage({ data: screenshot.url, x: 0.5, y: 1.0, w: '90%', h: '80%', sizing: { type: 'contain' } });
            break;
        case 'fit-center': // Nuovo nome del valore
            try {
                const slideWidthInches = 10;
                const slideHeightInches = 5.625;
                const dpi = 96;

                const dims = await getImageDimensions(screenshot.url);
                let imgWidthInches = dims.width / dpi;
                let imgHeightInches = dims.height / dpi;

                let finalX, finalY, finalW, finalH;

                // Se l'immagine è più grande della diapositiva (in larghezza o altezza), la ridimensioniamo
                if (imgWidthInches > slideWidthInches || imgHeightInches > slideHeightInches) {
                    const imageRatio = imgWidthInches / imgHeightInches;
                    const slideRatio = slideWidthInches / slideHeightInches;

                    if (imageRatio > slideRatio) {
                        // L'immagine è più "larga" della diapositiva, quindi la larghezza comanda
                        finalW = slideWidthInches;
                        finalH = finalW / imageRatio;
                        finalX = 0;
                        finalY = (slideHeightInches - finalH) / 2;
                    } else {
                        // L'immagine è più "alta" della diapositiva, quindi l'altezza comanda
                        finalH = slideHeightInches;
                        finalW = finalH * imageRatio;
                        finalY = 0;
                        finalX = (slideWidthInches - finalW) / 2;
                    }
                } else {
                    // Se l'immagine è più piccola della slide, la centriamo mantenendo le dimensioni originali
                    finalW = imgWidthInches;
                    finalH = imgHeightInches;
                    finalX = (slideWidthInches - finalW) / 2;
                    finalY = (slideHeightInches - finalH) / 2;
                }

                slide.addImage({
                    data: screenshot.url,
                    x: finalX,
                    y: finalY,
                    w: finalW,
                    h: finalH,
                });
            } catch (error) {
                console.error('Errore durante l\'aggiunta dell\'immagine centrata:', error);
                // Fallback a un layout sicuro in caso di errore
                slide.addImage({ data: screenshot.url, x: 0, y: 0, w: '100%', h: '100%', sizing: { type: 'contain' } });
                slide.addText("Errore nel caricamento dell'immagine", { x: 0, y: 0, w:'100%', h:'100%', align:'center', color:'FF0000', fontSize:18 });
            }
            break;
        case 'fill':
        default:
            slide.addImage({ data: screenshot.url, x: 0, y: 0, w: '100%', h: '100%', sizing: { type: 'cover' } });
            slide.addText(title, { x: 0.5, y: 0.2, w: 9, h: 0.6, fontSize: 24, bold: true, align: 'center', color: 'C00000', outline: { size: 1.5, color: 'FFFFFF' } });
            break;
    }
}

    function createComparisonSlide(pptx, group, index) {
        const slide = pptx.addSlide();
        let numImages = group.items.length;
        if (numImages > 4) {
            group.items = group.items.slice(0, 4);
            numImages = 4;
        }
        slide.addText(`Confronto: Slide ${index + 1}`, { x: 0.5, y: 0.1, w: 9, h: 0.5, fontSize: 22, bold: true, align: 'center', color: '363636' });

        const margin = 0.2;
        const slideWidth = 10;
        const slideHeight = 5.625;
        const availableWidth = slideWidth - (numImages + 1) * margin;
        const imageWidth = availableWidth / numImages;
        const categoryTitleH = 0.3;
        const categoryTitleY = 0.7;
        const imageY = categoryTitleY + categoryTitleH;
        const availableHeight = slideHeight - imageY - 0.4;

        group.items.forEach((item, i) => {
            const x = margin + i * (imageWidth + margin);
            if (item.category) {
                slide.addText(item.category, { x: x, y: categoryTitleY, w: imageWidth, h: categoryTitleH, fontSize: 10, align: 'center', color: '363636', bold: true });
            }
            slide.addImage({ data: item.url, x: x, y: imageY, w: imageWidth, h: availableHeight, sizing: { type: 'contain' } });
        });
    }

    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        statusDiv.style.color = '#555';
        if (message.action === 'screenshotTaken') {
            refreshScreenshotsView();
        } else if (message.action === 'updateStatus') {
            statusDiv.textContent = `[${message.current}/${message.total}] Apro: ${message.url}`;
        } else if (message.action === 'processingStarted') {
            screenshotsContainer.innerHTML = '';
            statusDiv.textContent = `Avvio del processo per ${message.total} URL...`;
        } else if (message.action === 'processingFinished') {
            statusDiv.textContent = 'Processo completato! Screenshot catturati.';
            startButton.disabled = false;
            fileInput.disabled = false;
            textUrlsInput.disabled = false;
            clearButton.disabled = currentScreenshots.length === 0;
        } else if (message.action === 'processingError') {
            statusDiv.textContent = `ERRORE: ${message.error}`;
            statusDiv.style.color = 'red';
        }
    });
    
    // --- INIZIO NUOVA SEZIONE: LOGICA PRESET MANAGER ---

    const placeholderImageUrl = "data:image/svg+xml;charset=UTF-8,%3csvg width='400' height='300' xmlns='http://www.w3.org/2000/svg'%3e%3crect width='400' height='300' fill='%23eee'/%3e%3ctext x='50%25' y='50%25' font-family='Arial' font-size='16' fill='%23999' text-anchor='middle' dominant-baseline='middle'%3eImmagine di Esempio 400x300%3c/text%3e%3c/svg%3e";

    function openPresetManager() {
        renderPresetManagerList();
        presetManagerModal.style.display = 'flex';
        presetManagerDetailsView.style.display = 'none';
        presetManagerPlaceholder.style.display = 'block';
        currentlyEditingPreset = null;
        if (presetManagerCropper) {
            presetManagerCropper.destroy();
            presetManagerCropper = null;
        }
    }

    function closePresetManager() {
        presetManagerModal.style.display = 'none';
        if (presetManagerCropper) {
            presetManagerCropper.destroy();
            presetManagerCropper = null;
        }
    }

    function renderPresetManagerList() {
        const presets = JSON.parse(localStorage.getItem(PRESETS_STORAGE_KEY)) || [];
        presetManagerList.innerHTML = '';
        if (presets.length === 0) {
            presetManagerList.innerHTML = '<li style="color: #888; padding: 10px;">Nessun preset salvato.</li>';
            return;
        }
        presets.forEach(preset => {
            const li = document.createElement('li');
            li.textContent = preset.name;
            li.style.cssText = 'padding: 10px; cursor: pointer; border-bottom: 1px solid #eee;';
            li.addEventListener('mouseenter', () => li.style.backgroundColor = '#f0f0f0');
            li.addEventListener('mouseleave', () => li.style.backgroundColor = 'transparent');
            li.addEventListener('click', () => {
                document.querySelectorAll('#preset-manager-list li').forEach(item => item.style.backgroundColor = 'transparent');
                li.style.backgroundColor = '#e0e0e0';
                showPresetDetails(preset.name);
            });
            presetManagerList.appendChild(li);
        });
    }

    async function showPresetDetails(presetName) {
        if (presetManagerCropper) {
            presetManagerCropper.destroy();
            presetManagerCropper = null;
        }
        currentlyEditingPreset = presetName;
        const presets = JSON.parse(localStorage.getItem(PRESETS_STORAGE_KEY)) || [];
        const preset = presets.find(p => p.name === presetName);

        if (!preset) {
            console.error("Preset non trovato:", presetName);
            return;
        }

        presetManagerPlaceholder.style.display = 'none';
        presetManagerDetailsView.style.display = 'block';

        presetManagerNameInput.value = preset.name;

        // Usa l'immagine salvata nel preset, o il placeholder se non disponibile (per vecchi preset)
        const sourceImageUrl = preset.imageUrl || placeholderImageUrl;
        
        presetOriginalImage.src = sourceImageUrl;
        presetCroppedImage.src = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"; // Immagine vuota temporanea

        try {
            // Applica il ritaglio all'immagine sorgente corretta
            const croppedUrl = await applyCropToImage(sourceImageUrl, preset.rect);
            presetCroppedImage.src = croppedUrl;
        } catch (error) {
            console.error("Errore durante l'applicazione del ritaglio di anteprima:", error);
            presetCroppedImage.src = ''; // Mostra vuoto in caso di errore
        }
    }

    function savePresetChanges() {
        if (!currentlyEditingPreset) return;

        const newName = presetManagerNameInput.value.trim();
        if (!newName) {
            alert("Il nome del preset non può essere vuoto.");
            return;
        }

        let presets = JSON.parse(localStorage.getItem(PRESETS_STORAGE_KEY)) || [];
        const presetIndex = presets.findIndex(p => p.name === currentlyEditingPreset);
        if (presetIndex === -1) return;

        // Controlla se il nuovo nome è già in uso (e non è il preset corrente)
        const isNameTaken = presets.some((p, index) => p.name === newName && index !== presetIndex);
        if (isNameTaken) {
            alert(`Un preset chiamato "${newName}" esiste già.`);
            return;
        }

        // Se il cropper è attivo, salva le nuove coordinate
        if (presetManagerCropper) {
            const newRect = {
                x: presetManagerCropper.cropArea.x / presetManagerCropper.canvas.width,
                y: presetManagerCropper.cropArea.y / presetManagerCropper.canvas.height,
                width: presetManagerCropper.cropArea.width / presetManagerCropper.canvas.width,
                height: presetManagerCropper.cropArea.height / presetManagerCropper.canvas.height
            };
            presets[presetIndex].rect = newRect;
        }

        presets[presetIndex].name = newName;
        localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets));

        // Aggiorna lo stato e la UI
        currentlyEditingPreset = newName;
        renderPresetManagerList();
        populatePresetsDropdown(); // Aggiorna anche il dropdown nel modale principale
        alert("Preset aggiornato con successo!");

        if (presetManagerCropper) {
            presetManagerCropper.destroy();
            presetManagerCropper = null;
        }
        showPresetDetails(newName); // Ricarica i dettagli
    }

    function deletePresetFromManager() {
        if (!currentlyEditingPreset || !confirm(`Sei sicuro di voler eliminare il preset "${currentlyEditingPreset}"?`)) {
            return;
        }

        let presets = JSON.parse(localStorage.getItem(PRESETS_STORAGE_KEY)) || [];
        presets = presets.filter(p => p.name !== currentlyEditingPreset);
        localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets));

        // Resetta la UI
        currentlyEditingPreset = null;
        presetManagerDetailsView.style.display = 'none';
        presetManagerPlaceholder.style.display = 'block';
        renderPresetManagerList();
        populatePresetsDropdown();
        alert("Preset eliminato.");
    }

    function adjustPresetCrop() {
        if (!currentlyEditingPreset) return;
        if (presetManagerCropper) {
            presetManagerCropper.destroy();
        }

        const presets = JSON.parse(localStorage.getItem(PRESETS_STORAGE_KEY)) || [];
        const preset = presets.find(p => p.name === currentlyEditingPreset);
        if (!preset) return;

        presetManagerCropper = new CropCanvas(presetOriginalImage, {
            aspectRatio: null,
            minWidth: 20,
            minHeight: 20,
            // Pre-imposta l'area di ritaglio basata sul preset
            initialCrop: {
                x: preset.rect.x * presetOriginalImage.naturalWidth,
                y: preset.rect.y * presetOriginalImage.naturalHeight,
                width: preset.rect.width * presetOriginalImage.naturalWidth,
                height: preset.rect.height * presetOriginalImage.naturalHeight
            }
        });
    }

    // Listeners per il Preset Manager
    presetManagerButton.addEventListener('click', openPresetManager);
    presetManagerClose.addEventListener('click', closePresetManager);
    presetManagerModal.addEventListener('click', (e) => { if (e.target === presetManagerModal) closePresetManager(); });
    presetManagerSaveButton.addEventListener('click', savePresetChanges);
    presetManagerDeleteButton.addEventListener('click', deletePresetFromManager);
    presetManagerAdjustButton.addEventListener('click', adjustPresetCrop);

    // --- FINE NUOVA SEZIONE: LOGICA PRESET MANAGER ---

    const init = () => {
        document.querySelectorAll('#filter-buttons-container .filter-btn').forEach(button => {
            button.addEventListener('click', () => {
                document.querySelector('#filter-buttons-container .filter-btn.active').classList.remove('active');
                button.classList.add('active');
                activeFilter = button.dataset.filter;
                
                if (activeFilter === 'meta') {
                    categoryFilterContainer.style.display = 'flex';
                } else {
                    categoryFilterContainer.style.display = 'none';
                    activeCategoryFilter = 'all';
                    document.querySelectorAll('.category-btn.active').forEach(b => b.classList.remove('active'));
                    document.querySelector('.category-btn[data-category-filter="all"]').classList.add('active');
                }
                refreshScreenshotsView();
            });
        });

        document.querySelectorAll('.category-btn').forEach(button => {
            button.addEventListener('click', () => {
                document.querySelector('.category-btn.active').classList.remove('active');
                button.classList.add('active');
                activeCategoryFilter = button.dataset.categoryFilter;
                refreshScreenshotsView();
            });
        });

        refreshScreenshotsView();
        updateStartButtonState();
        populatePresetsDropdown();
        renderCropLog();
        
        // MODIFICA 1: Listener per import/export preset
        exportPresetsButton.addEventListener('click', exportPresets);
        importPresetsInput.addEventListener('change', importPresets);
        
        chrome.storage.local.get('capturedScreenshots', (result) => {
            if (result.capturedScreenshots && result.capturedScreenshots.length > 0) {
                 statusDiv.textContent = `Sessione precedente caricata con ${result.capturedScreenshots.length} elementi.`;
            }
        });
    };
    
    init();
});