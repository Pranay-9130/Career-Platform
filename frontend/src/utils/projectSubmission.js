export const shouldReplaceCoverWithScreenshot = (coverUrl, presetCoverUrls) =>
  !coverUrl || presetCoverUrls.has(coverUrl);

export const validateFeatureInput = (input, existingFeatures = []) => {
  const trimmed = (input || '').trim();
  if (!trimmed) {
    return {
      isValid: false,
      error: 'Please enter a feature before clicking Add Feature.',
    };
  }
  const isDuplicate = (existingFeatures || []).some(
    (feat) => feat.trim().toLowerCase() === trimmed.toLowerCase()
  );
  if (isDuplicate) {
    return {
      isValid: false,
      error: 'This feature has already been added to your list.',
    };
  }
  return {
    isValid: true,
    feature: trimmed,
    error: null,
  };
};

// The submission wizard has three steps. The six form panels are grouped into them.
export const PANEL_STEP = { 1: 1, 2: 1, 3: 1, 4: 2, 5: 2, 6: 3 };

const filled = (value) => Boolean(value && String(value).trim());

// Step 1: title, category, short description and at least one technology.
export const isProjectDetailsValid = (formData) =>
  (formData?.title || '').trim().length >= 3 &&
  filled(formData?.domain) &&
  filled(formData?.short_description) &&
  (formData?.tech_stack || []).length >= 1;

// Step 2: the code is shared as a repository link or a ZIP. A live demo is optional.
export const hasProjectSource = (formData) => filled(formData?.github_url) || filled(formData?.zip_storage_key);

// Why the project cannot be submitted yet, or null when it can.
export const submissionBlocker = (formData) => {
  if (!isProjectDetailsValid(formData)) {
    return 'Finish the project details: title, category, short description and at least one technology.';
  }
  if (!hasProjectSource(formData)) return 'Add a repository URL or upload a ZIP of the source code.';
  if (!formData?.ownership_confirmed) return 'Confirm that you own this project or have permission to share it.';
  return null;
};

const HARD_ZIP_MB = 50;

// Largest ZIP the admin allows, never above the 50 MB hard cap.
export const zipLimitBytes = (settings) => {
  const mb = Number(settings?.upload_limits?.project_zip_mb);
  const capped = Number.isFinite(mb) && mb > 0 ? Math.min(mb, HARD_ZIP_MB) : HARD_ZIP_MB;
  return capped * 1024 * 1024;
};

// Whole upload percentage from an axios progress event, or null when the size is unknown.
export const uploadPercent = (event) => {
  if (!event || !event.total) return null;
  return Math.min(100, Math.floor((event.loaded / event.total) * 100));
};
