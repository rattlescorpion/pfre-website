(function () {
  'use strict';

  function initVoiceNotes() {
    const notes = document.getElementById('nlNotes');
    if (!notes || notes.dataset.voiceReady === 'true') return;
    notes.dataset.voiceReady = 'true';

    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const button = document.createElement('button');
    button.type = 'button';
    button.id = 'voiceLeadNotesBtn';
    button.className = 'btn btn-outline btn-sm';
    button.style.marginTop = '8px';
    button.setAttribute('aria-label', 'Dictate lead notes');
    button.textContent = '🎙️ Dictate notes';

    const status = document.createElement('span');
    status.id = 'voiceLeadNotesStatus';
    status.className = 'text-xs text-muted';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    status.style.marginLeft = '10px';

    notes.insertAdjacentElement('afterend', button);
    button.insertAdjacentElement('afterend', status);

    if (!Recognition) {
      button.disabled = true;
      button.title = 'Speech recognition is not supported by this browser.';
      status.textContent = 'Voice dictation is not supported in this browser. You can type notes normally.';
      return;
    }

    let recognition = null;
    let listening = false;
    let finalText = '';

    function setState(active, message) {
      listening = active;
      button.textContent = active ? '⏹ Stop dictation' : '🎙️ Dictate notes';
      button.setAttribute('aria-pressed', String(active));
      status.textContent = message || (active ? 'Listening… speak clearly.' : '');
    }

    button.addEventListener('click', function () {
      if (listening) {
        if (recognition) recognition.stop();
        return;
      }

      recognition = new Recognition();
      recognition.lang = 'en-IN';
      recognition.continuous = true;
      recognition.interimResults = true;
      finalText = '';

      recognition.onstart = function () {
        setState(true, 'Listening… speak clearly. Select Stop dictation when finished.');
      };

      recognition.onresult = function (event) {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const phrase = event.results[i][0].transcript;
          if (event.results[i].isFinal) finalText += phrase + ' ';
          else interim += phrase;
        }
        const existing = notes.value.trimEnd();
        const separator = existing && finalText ? ' ' : '';
        notes.value = existing + separator + finalText.trim() + (interim ? ' ' + interim : '');
        notes.dispatchEvent(new Event('input', { bubbles: true }));
      };

      recognition.onerror = function (event) {
        const messages = {
          'not-allowed': 'Microphone permission was denied. Allow microphone access in your browser settings.',
          'service-not-allowed': 'Speech recognition service is unavailable.',
          'no-speech': 'No speech was detected. Try again in a quieter place.',
          'audio-capture': 'No microphone was detected.'
        };
        setState(false, messages[event.error] || 'Voice dictation stopped: ' + event.error);
      };

      recognition.onend = function () {
        setState(false, status.textContent === 'Listening… speak clearly. Select Stop dictation when finished.' ? 'Dictation finished.' : status.textContent);
        recognition = null;
      };

      try {
        recognition.start();
      } catch (error) {
        setState(false, 'Could not start voice dictation. Please try again.');
      }
    });

    const modal = document.getElementById('newLeadModal');
    if (modal) {
      modal.addEventListener('click', function (event) {
        if (event.target === modal && listening && recognition) recognition.stop();
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initVoiceNotes);
  } else {
    initVoiceNotes();
  }
})();