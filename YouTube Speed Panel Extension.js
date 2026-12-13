// ==UserScript==
// @name         YouTube Speed Panel Extension
// @namespace    http://tampermonkey.net/
// @version      1.9
// @description  Extend YouTube's variable speed panel with extra presets and controls up to 16x, with minimal overhead.
// @match        https://www.youtube.com/*
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const config = {
    debug: false,
    extraSpeeds: [3.0, 5.0, 7.0, 9.0, 10.0],
    sliderMin: 0.25,
    sliderMax: 16,
    sliderStep: 0.05,
  };

  function log(...args) {
    if (!config.debug) return;
    console.log('[YT-Speed-Panel-Ext]', ...args);
  }

  function getVideo() {
    return document.querySelector('video.html5-main-video') || document.querySelector('video');
  }

   function injectStyles() {
    if (document.getElementById('yt-speed-panel-two-row-native-style')) {
      return;
    }

    const style = document.createElement('style');
    style.id = 'yt-speed-panel-two-row-native-style';

    style.textContent = `
      /*
       * Apply only while the native variable-speed screen is visible.
       * The larger panel prevents a second row from being clipped.
       */
      .ytp-popup.ytp-settings-menu:has(.ytp-variable-speed-panel-content) {
        width: 330px !important;
        height: 310px !important;
      }

      .ytp-popup.ytp-settings-menu:has(.ytp-variable-speed-panel-content)
      .ytp-panel {
        width: 330px !important;
        height: 310px !important;
      }

      .ytp-variable-speed-panel-content {
        height: 253px !important;
        overflow: visible !important;
      }

      /*
       * Five buttons on each row.
       * A sixth native preset automatically moves to the next row.
       */
      .ytp-variable-speed-panel-chips {
        display: grid !important;
        grid-template-columns: repeat(5, minmax(0, 1fr)) !important;
        grid-auto-rows: 38px !important;
        gap: 8px 6px !important;

        width: 100% !important;
        min-height: 84px !important;
        height: auto !important;
        padding: 4px 12px 10px !important;

        overflow: visible !important;
        box-sizing: border-box !important;
      }

      .ytp-variable-speed-panel-chips
      .ytp-variable-speed-panel-preset-button-wrapper {
        display: block !important;
        width: auto !important;
        min-width: 0 !important;
        height: 38px !important;
        margin: 0 !important;
      }

      .ytp-variable-speed-panel-chips
      .ytp-variable-speed-panel-preset-button {
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;

        width: 100% !important;
        min-width: 0 !important;
        height: 38px !important;
        margin: 0 !important;
      }

      /*
       * Retain the native Premium marker's position when YouTube shows it.
       */
      .ytp-variable-speed-panel-chips
      .ytp-variable-speed-panel-premium-upsell-icon {
        flex: 0 0 auto !important;
        margin-left: 3px !important;
      }

      .ytp-variable-speed-panel-preset-button-label-text {
       visibility: hidden !important;
        pointer-events: none !important;
        display: none !important;
      }

      .ytp-variable-speed-panel-preset-button-wrapper:has(
        .ytp-variable-speed-panel-premium-upsell-icon
      ) {
        visibility: hidden !important;
        pointer-events: none !important;
        display: none !important;
      }
    `;

    document.head.appendChild(style);
    log('Two-row native preset style injected');
  }

  function getSpeedPanel() {
    const popup = document.querySelector('.ytp-popup.ytp-settings-menu');
    if (!popup) return null;
    const content = popup.querySelector('.ytp-variable-speed-panel-content');
    if (!content) return null;
    return { popup, content };
  }

  function logPremiumGate(content) {
    const premiumBadge = content.querySelector('.ytp-variable-speed-panel-premium-badge');
    const premiumIcon = content.querySelector('.ytp-variable-speed-panel-premium-upsell-icon');
    const premiumChipWrapper = premiumIcon ? premiumIcon.closest('.ytp-variable-speed-panel-preset-button-wrapper') : null;

    log('Premium gate:', {
      badgeFound: !!premiumBadge,
      iconFound: !!premiumIcon,
      chipWrapperFound: !!premiumChipWrapper
    });
  }

  function setPlaybackRate(content, rate) {
    const video = getVideo();
    if (!video) return;

    const boundedRate = Math.min(config.sliderMax, Math.max(config.sliderMin, rate));
    const normalizedRate = Number(boundedRate.toFixed(2));
    video.playbackRate = normalizedRate;

    const slider = content.querySelector('input.ytp-varispeed-input-slider.ytp-input-slider');
    if (slider) updateSliderAppearance(slider, normalizedRate);

    const row = content.querySelector('.ytp-variable-speed-panel-slider-container');
    const minusButton = row ? getSpeedButton(row, -1) : null;
    const plusButton = row ? getSpeedButton(row, 1) : null;
    if (minusButton) minusButton.disabled = normalizedRate <= config.sliderMin;
    if (plusButton) plusButton.disabled = normalizedRate >= config.sliderMax;
    updateSpeedWording(content, normalizedRate);
  }

  function getSpeedButton(row, direction) {
    const symbol = direction > 0 ? '+' : '-';
    return Array.from(row.querySelectorAll('.ytp-variable-speed-panel-increment-button'))
      .find(button => button.textContent.trim() === symbol) || null;
  }

  function updateSliderAppearance(slider, rate) {
    const percent = ((rate - config.sliderMin) / (config.sliderMax - config.sliderMin)) * 100;
    slider.value = String(rate);
    slider.setAttribute('aria-valuenow', String(rate));
    slider.setAttribute('aria-valuemin', String(config.sliderMin));
    slider.setAttribute('aria-valuemax', String(config.sliderMax));
    slider.setAttribute('aria-valuetext', rate.toFixed(2));
    slider.style.setProperty('--yt-slider-shape-gradient-percent', `${percent}%`);
  }

  function patchSlider(content) {
    const nativeSlider = content.querySelector('input.ytp-varispeed-input-slider.ytp-input-slider');
    if (!nativeSlider) {
      log('patchSlider(): slider not found');
      return false;
    }

    const nativeRow = nativeSlider.closest('.ytp-variable-speed-panel-slider-container');
    if (!nativeRow) {
      log('patchSlider(): native speed control row not found');
      return false;
    }

    const row = nativeRow.cloneNode(true);
    const slider = row.querySelector('input.ytp-varispeed-input-slider.ytp-input-slider');
    if (!slider) {
      log('patchSlider(): cloned slider not found');
      return false;
    }

    nativeRow.replaceWith(row);
    row.dataset.ytSpeedPanelCustom = 'true';
    slider.dataset.ytSpeedPanelCustom = 'true';
    slider.setAttribute('min', String(config.sliderMin));
    slider.setAttribute('max', String(config.sliderMax));
    slider.setAttribute('step', String(config.sliderStep));
    slider.setAttribute('aria-valuemin', String(config.sliderMin));
    slider.setAttribute('aria-valuemax', String(config.sliderMax));

    const video = getVideo();
    const initialRate = video ? video.playbackRate : parseFloat(nativeSlider.value);
    updateSliderAppearance(
      slider,
      Math.min(config.sliderMax, Math.max(config.sliderMin, initialRate))
    );

    slider.addEventListener('input', event => {
      event.stopImmediatePropagation();
      const rate = parseFloat(slider.value);
      setPlaybackRate(content, rate);
      log('slider input', rate);
    }, { once: false });

    if (!patchSpeedButtons(content, row, slider)) return false;

    log('patchSlider(): slider patched', {
      min: slider.min,
      max: slider.max,
      step: slider.step
    });
    return true;
  }

  function patchSpeedButtons(content, row, slider) {
    let buttonsPatched = true;
    [
      { direction: -1 },
      { direction: 1 }
    ].forEach(({ direction }) => {
      const button = getSpeedButton(row, direction);
      if (!button) {
        log('patchSpeedButtons(): button not found', direction);
        buttonsPatched = false;
        return;
      }

      button.dataset.ytSpeedPanelCustom = 'true';
      button.addEventListener('click', event => {
        event.preventDefault();
        event.stopImmediatePropagation();

        const currentRate = parseFloat(slider.value);
        setPlaybackRate(content, currentRate + direction * config.sliderStep);
        log('speed button clicked', direction > 0 ? 'plus' : 'minus', slider.value);
      });
    });
    return buttonsPatched;
  }

  function hasCustomSpeedControls(content) {
    const row = content.querySelector('.ytp-variable-speed-panel-slider-container');
    if (!row || row.dataset.ytSpeedPanelCustom !== 'true') return false;

    const slider = row.querySelector('input.ytp-varispeed-input-slider.ytp-input-slider');
    const minusButton = getSpeedButton(row, -1);
    const plusButton = getSpeedButton(row, 1);

    return !!slider &&
      slider.dataset.ytSpeedPanelCustom === 'true' &&
      Number(slider.min) === config.sliderMin &&
      Number(slider.max) === config.sliderMax &&
      Number(slider.step) === config.sliderStep &&
      !!minusButton &&
      minusButton.dataset.ytSpeedPanelCustom === 'true' &&
      !!plusButton &&
      plusButton.dataset.ytSpeedPanelCustom === 'true';
  }

   function updateSpeedWording(content, speed) {
        const text = `${Number(speed).toFixed(2)}x`;
        const mainDisplay = content.querySelector('.ytp-variable-speed-panel-display > span');
        const sliderDisplay = content.querySelector('.ytp-speedslider-text');

         if (mainDisplay && mainDisplay.textContent !== text) mainDisplay.textContent = text;
         if (sliderDisplay && sliderDisplay.textContent !== text) sliderDisplay.textContent = text;
    }

   function syncSpeedPanelFromVideo(content) {
     const video = getVideo();
     if (!video || !hasCustomSpeedControls(content)) return;

     const rate = Math.min(config.sliderMax, Math.max(config.sliderMin, video.playbackRate));
     const slider = content.querySelector('input.ytp-varispeed-input-slider.ytp-input-slider');
     const row = content.querySelector('.ytp-variable-speed-panel-slider-container');
     if (slider && Number(slider.value) !== rate) updateSliderAppearance(slider, rate);

     const minusButton = row ? getSpeedButton(row, -1) : null;
     const plusButton = row ? getSpeedButton(row, 1) : null;
     if (minusButton) minusButton.disabled = rate <= config.sliderMin;
     if (plusButton) plusButton.disabled = rate >= config.sliderMax;
     updateSpeedWording(content, rate);
   }

   function syncSettingsMenuFromVideo() {
     const video = getVideo();
     const popup = document.querySelector('.ytp-popup.ytp-settings-menu');
     if (!video || !popup) return;

     const speedItem = Array.from(popup.querySelectorAll('.ytp-menuitem')).find(item => {
       const path = item.querySelector('.ytp-menuitem-icon path');
       const pathData = path ? path.getAttribute('d') || '' : '';
       const label = item.querySelector('.ytp-menuitem-label');
       const labelText = label ? label.textContent.trim() : '';
       return pathData.startsWith('M12 1c1.44') ||
         /^(playback speed|播放速度)$/i.test(labelText);
     });
     const value = speedItem ? speedItem.querySelector('.ytp-menuitem-content') : null;
     if (!value) return;

     const rate = Number(video.playbackRate.toFixed(2));
     const text = rate === 1 ? 'Normal' : String(rate);
     if (value.textContent.trim() !== text) value.textContent = text;
   }

  function patchPresetChips(content) {
    const chipsContainer = content.querySelector('.ytp-variable-speed-panel-chips');
    if (!chipsContainer) {
      log('patchPresetChips(): chips container not found');
      return;
    }

    // Remove previous extras for this open
    chipsContainer.querySelectorAll('.ytp-variable-speed-panel-extra-chip').forEach(el => el.remove());

    config.extraSpeeds.forEach(speed => {
      const wrapper = document.createElement('div');
      wrapper.className = 'ytp-variable-speed-panel-preset-button-wrapper ytp-variable-speed-panel-extra-chip';
      wrapper.setAttribute('aria-hidden', 'false');

      const button = document.createElement('button');
      button.className = 'ytp-button ytp-variable-speed-panel-preset-button ytp-variable-speed-panel-button';
      button.type = 'button';

      const span = document.createElement('span');
      span.textContent = `${speed.toFixed(1)}`;

      button.appendChild(span);
      wrapper.appendChild(button);

      button.addEventListener('click', () => {
        setPlaybackRate(content, speed);

        log('extra chip clicked', speed);
      });

      chipsContainer.appendChild(wrapper);
      log('patchPresetChips(): extra chip added', speed);
    });
  }

  function patchOnceWhenPanelIsOpen() {
    const panel = getSpeedPanel();
    if (!panel) return;
    const { popup, content } = panel;
    const innerPanel = content.closest('.ytp-panel');

    popup.style.width = '330px';
    popup.style.height = '330px';

    if (innerPanel) {
      innerPanel.style.width = '330px';
      innerPanel.style.height = '330px';
    }

    if (!hasCustomSpeedControls(content)) {
      patchSlider(content);
    }

    if (!content.__ytSpeedPanelPresetsPatched &&
        content.querySelector('.ytp-variable-speed-panel-chips')) {
      logPremiumGate(content);
      patchPresetChips(content);
      content.__ytSpeedPanelPresetsPatched = true;
    }

    syncSpeedPanelFromVideo(content);
    log('patchOnceWhenPanelIsOpen(): done');
  }

  // Observe only the settings popup area, not the whole document
  function setupObserver() {
    const root = document.body || document.documentElement;
    if (!root) return;

    const observer = new MutationObserver(() => {
      // When DOM changes, try once; cheap check
      syncSettingsMenuFromVideo();
      patchOnceWhenPanelIsOpen();
    });

    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['min', 'max', 'step']
    });
    log('MutationObserver set up');
  }

  // Initial setup
  document.addEventListener('DOMContentLoaded', () => {
    setupObserver();
  });

  window.addEventListener('load', () => {
    setupObserver();
  });

  window.addEventListener('yt-navigate-finish', () => {
    injectStyles();
  });
})();