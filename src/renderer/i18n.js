'use strict';

/**
 * BT2-RAR translations (English + Khmer).
 * Exposed as window.BT2I18N for the renderer.
 */
(function initI18n() {
  const translations = {
    en: {
      tagline: 'Open, protect and pack your files with ease',
      tabExtract: 'Extract',
      tabCompress: 'Compress',

      dropArchiveTitle: 'Drop your archive here',
      dropArchiveHint: 'ZIP, RAR, TAR, TAR.GZ and more',
      chooseArchive: 'Choose archive',
      dropFilesTitle: 'Drop files or folders here',
      dropFilesHint: 'They will be packed into a new archive',
      addFiles: 'Add files',
      addFolder: 'Add folder',

      archiveSelected: 'Archive',
      changeArchive: 'Change',
      clear: 'Clear',
      archiveEmpty: 'This archive is empty',
      entriesCount: '{count} items',
      filesCount: '{count} files',
      foldersCount: '{count} folders',
      moreEntries: '+{count} more items',
      noArchiveSelected: 'No archive selected',
      encryptedBadge: 'Encrypted',
      archiveProtected: 'This archive is protected. Enter its password.',
      archiveHasEncryptedFiles: 'Some files are encrypted. Enter the password to extract them.',
      noPasswordNeeded: 'No password needed',
      passwordLabel: 'Password',
      passwordPlaceholder: 'Enter archive password',
      passwordOptional: 'Password (optional)',
      passwordOptionalPlaceholder: 'Leave empty for no password',
      confirmPassword: 'Confirm password',
      confirmPasswordPlaceholder: 'Repeat the password',
      passwordMismatch: 'Passwords do not match',
      testPassword: 'Test',
      testingPassword: 'Testing…',
      passwordOk: 'Password is correct',
      passwordWrong: 'Wrong password',
      passwordMissing: 'Enter a password first',
      showPassword: 'Show password',
      hidePassword: 'Hide password',
      testHint: 'Test the password before extracting',

      destination: 'Extract to',
      browse: 'Browse',
      chooseDestination: 'Choose a destination folder',
      extract: 'Extract',
      extracting: 'Extracting…',
      cancel: 'Cancel',
      cancelled: 'Cancelled',
      progress: 'Progress',
      openFolder: 'Open folder',
      extractSuccess: 'Files extracted successfully',
      extractWarning: 'Extracted with warnings',
      extractHere: 'Extract to a new folder',
      view: 'View',
      open: 'Open',
      close: 'Close',
      openWithDefault: 'Open with default app',
      previewUnavailable: 'No preview available for this file type.',
      previewTooLarge: 'This file is too large to preview.',
      previewTruncated: 'Showing the first part of the file.',
      previewEmpty: 'This file is empty.',

      formatLabel: 'Archive format',
      formatZipHint: 'Best compatibility',
      formatRarHint: 'Needs WinRAR to create',
      formatTarHint: 'Uncompressed bundle',
      formatTarGzHint: 'Compressed bundle',
      itemsToCompress: 'Items to compress',
      noItemsYet: 'No files added yet',
      clearAll: 'Clear all',
      remove: 'Remove',
      outputLabel: 'Save archive as',
      change: 'Change',
      outputAutoHint: 'Saved next to your files',
      compress: 'Compress',
      compressing: 'Compressing…',
      compressSuccess: 'Archive created successfully',
      compressEmpty: 'Add files or folders to begin',
      rarUnavailable: 'Creating RAR archives needs WinRAR installed. Choose ZIP or TAR instead.',
      tarNoPassword: 'TAR archives cannot be password protected. Choose ZIP or RAR.',
      zipPasswordHint: 'AES-256 encryption',
      rarPasswordHint: 'Protected by RAR',

      overwriteTitle: 'Replace existing file?',
      overwriteMessage: 'An archive with this name already exists.',
      overwriteDetail: 'Do you want to replace it?',
      replace: 'Replace',
      keepBoth: 'Cancel',

      ready: 'Ready',
      done: 'Done',
      errorGeneric: 'Something went wrong',
      fileNotFound: 'File not found',
      folder: 'Folder',
      file: 'File',
      archive: 'Archive',

      footerDeveloped: 'Designed & developed by',
      footerRole: 'Software Developer',
      madeWithCare: 'Made with care · Khmer & English',

      themeLight: 'Light theme',
      themeDark: 'Dark theme',
      language: 'Language',
      secureLocal: 'Your files never leave this computer'
    },

    km: {
      tagline: 'បើក ការពារ និងបង្ហាប់ឯកសារ ដោយងាយស្រួល',
      tabExtract: 'ស្រង់ចេញ',
      tabCompress: 'បង្ហាប់',

      dropArchiveTitle: 'ទម្លាក់ឯកសារបង្ហាប់នៅទីនេះ',
      dropArchiveHint: 'ZIP, RAR, TAR, TAR.GZ និងផ្សេងៗទៀត',
      chooseArchive: 'ជ្រើសរើសឯកសារ',
      dropFilesTitle: 'ទម្លាក់ឯកសារ ឬថតនៅទីនេះ',
      dropFilesHint: 'ពួកវានឹងត្រូវបង្ហាប់ទៅជាឯកសារថ្មី',
      addFiles: 'បន្ថែមឯកសារ',
      addFolder: 'បន្ថែមថត',

      archiveSelected: 'ឯកសារបង្ហាប់',
      changeArchive: 'ប្តូរ',
      clear: 'សម្អាត',
      archiveEmpty: 'ឯកសារនេះទទេ',
      entriesCount: '{count} ធាតុ',
      filesCount: '{count} ឯកសារ',
      foldersCount: '{count} ថត',
      moreEntries: '+{count} ទៀត',
      noArchiveSelected: 'មិនបានជ្រើសរើសឯកសារ',
      encryptedBadge: 'បានចាក់សោ',
      archiveProtected: 'ឯកសារនេះត្រូវបានការពារ។ សូមបញ្ចូលពាក្យសម្ងាត់។',
      archiveHasEncryptedFiles: 'ឯកសារខ្លះបានចាក់សោ។ សូមបញ្ចូលពាក្យសម្ងាត់ដើម្បីស្រង់ចេញ។',
      noPasswordNeeded: 'មិនត្រូវការពាក្យសម្ងាត់',
      passwordLabel: 'ពាក្យសម្ងាត់',
      passwordPlaceholder: 'បញ្ចូលពាក្យសម្ងាត់របស់ឯកសារ',
      passwordOptional: 'ពាក្យសម្ងាត់ (ស្រេចចិត្ត)',
      passwordOptionalPlaceholder: 'ទុកទទេ ប្រសិនបើមិនចង់ដាក់ពាក្យសម្ងាត់',
      confirmPassword: 'បញ្ជាក់ពាក្យសម្ងាត់',
      confirmPasswordPlaceholder: 'បញ្ចូលពាក្យសម្ងាត់ម្តងទៀត',
      passwordMismatch: 'ពាក្យសម្ងាត់មិនដូចគ្នា',
      testPassword: 'សាកល្បង',
      testingPassword: 'កំពុងសាកល្បង…',
      passwordOk: 'ពាក្យសម្ងាត់ត្រឹមត្រូវ',
      passwordWrong: 'ពាក្យសម្ងាត់មិនត្រឹមត្រូវ',
      passwordMissing: 'សូមបញ្ចូលពាក្យសម្ងាត់ជាមុន',
      showPassword: 'បង្ហាញពាក្យសម្ងាត់',
      hidePassword: 'លាក់ពាក្យសម្ងាត់',
      testHint: 'សាកល្បងពាក្យសម្ងាត់មុនពេលស្រង់ចេញ',

      destination: 'ស្រង់ចេញទៅ',
      browse: 'ជ្រើសរើស',
      chooseDestination: 'ជ្រើសរើសទីតាំងរក្សាទុក',
      extract: 'ស្រង់ចេញ',
      extracting: 'កំពុងស្រង់ចេញ…',
      cancel: 'បោះបង់',
      cancelled: 'បានបោះបង់',
      progress: 'ដំណើរការ',
      openFolder: 'បើកថត',
      extractSuccess: 'ស្រង់ឯកសារចេញដោយជោគជ័យ',
      extractWarning: 'ស្រង់ចេញរួច ប៉ុន្តែមានការជូនដំណឹង',
      extractHere: 'ស្រង់ចេញទៅថតថ្មី',
      view: 'មើល',
      open: 'បើក',
      close: 'បិទ',
      openWithDefault: 'បើកជាមួយកម្មវិធីលំនាំដើម',
      previewUnavailable: 'មិនអាចមើលជាមុនបានសម្រាប់ប្រភេទឯកសារនេះទេ។',
      previewTooLarge: 'ឯកសារនេះធំពេក មិនអាចមើលជាមុនបានទេ។',
      previewTruncated: 'បង្ហាញតែផ្នែកដំបូងនៃឯកសារប៉ុណ្ណោះ។',
      previewEmpty: 'ឯកសារនេះទទេ។',

      formatLabel: 'ទ្រង់ទ្រាយឯកសារ',
      formatZipHint: 'ឆបគ្នាល្អបំផុត',
      formatRarHint: 'ត្រូវការ WinRAR ដើម្បីបង្កើត',
      formatTarHint: 'បណ្តុំមិនបង្ហាប់',
      formatTarGzHint: 'បណ្តុំបង្ហាប់',
      itemsToCompress: 'ឯកសារដែលត្រូវបង្ហាប់',
      noItemsYet: 'មិនទាន់មានឯកសារបន្ថែម',
      clearAll: 'សម្អាតទាំងអស់',
      remove: 'ដកចេញ',
      outputLabel: 'រក្សាទុកឯកសារជា',
      change: 'ប្តូរ',
      outputAutoHint: 'រក្សាទុកក្បែរឯកសាររបស់អ្នក',
      compress: 'បង្ហាប់',
      compressing: 'កំពុងបង្ហាប់…',
      compressSuccess: 'បង្កើតឯកសារបង្ហាប់ដោយជោគជ័យ',
      compressEmpty: 'បន្ថែមឯកសារ ឬថតដើម្បីចាប់ផ្តើម',
      rarUnavailable: 'ការបង្កើត RAR ត្រូវការ WinRAR។ សូមជ្រើសរើស ZIP ឬ TAR។',
      tarNoPassword: 'ឯកសារ TAR មិនអាចដាក់ពាក្យសម្ងាត់បានទេ។ សូមជ្រើសរើស ZIP ឬ RAR។',
      zipPasswordHint: 'ការចាក់សោ AES-256',
      rarPasswordHint: 'ការពារដោយ RAR',

      overwriteTitle: 'ជំនួសឯកសារដែលមានស្រាប់?',
      overwriteMessage: 'ឯកសារបង្ហាប់ឈ្មោះនេះមានរួចហើយ។',
      overwriteDetail: 'តើអ្នកចង់ជំនួសវាទេ?',
      replace: 'ជំនួស',
      keepBoth: 'បោះបង់',

      ready: 'ត្រៀមរួច',
      done: 'រួចរាល់',
      errorGeneric: 'មានបញ្ហាកើតឡើង',
      fileNotFound: 'រកមិនឃើញឯកសារ',
      folder: 'ថត',
      file: 'ឯកសារ',
      archive: 'ឯកសារបង្ហាប់',

      footerDeveloped: 'រចនា និងអភិវឌ្ឍដោយ',
      footerRole: 'អ្នកអភិវឌ្ឍកម្មវិធី',
      madeWithCare: 'ធ្វើឡើងដោយយកចិត្តទុកដាក់ · ខ្មែរ និងអង់គ្លេស',

      themeLight: 'ផ្ទៃភ្លឺ',
      themeDark: 'ផ្ទៃងងឹត',
      language: 'ភាសា',
      secureLocal: 'ឯកសាររបស់អ្នកមិនចេញពីកុំព្យូទ័រនេះទេ'
    }
  };

  let currentLang = 'en';

  function t(key, vars) {
    const dict = translations[currentLang] || translations.en;
    let value = dict[key];
    if (value === undefined) value = translations.en[key];
    if (value === undefined) value = key;
    if (vars) {
      for (const [name, replacement] of Object.entries(vars)) {
        value = value.split(`{${name}}`).join(String(replacement));
      }
    }
    return value;
  }

  function applyLanguage(lang) {
    currentLang = translations[lang] ? lang : 'en';
    document.documentElement.lang = currentLang === 'km' ? 'km' : 'en';
    document.documentElement.dataset.lang = currentLang;

    document.querySelectorAll('[data-i18n]').forEach((element) => {
      element.textContent = t(element.dataset.i18n);
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((element) => {
      element.placeholder = t(element.dataset.i18nPlaceholder);
    });
    document.querySelectorAll('[data-i18n-title]').forEach((element) => {
      element.title = t(element.dataset.i18nTitle);
    });
    document.querySelectorAll('[data-i18n-aria]').forEach((element) => {
      element.setAttribute('aria-label', t(element.dataset.i18nAria));
    });

    try {
      localStorage.setItem('bt2.lang', currentLang);
    } catch {
      /* storage may be unavailable */
    }
    return currentLang;
  }

  function getLanguage() {
    return currentLang;
  }

  window.BT2I18N = { t, applyLanguage, getLanguage };
})();
