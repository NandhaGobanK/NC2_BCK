/* Neydhal Clothing Global Storefront Left Navigation Drawer */
(function () {
  'use strict';
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.location.pathname.startsWith('/admin') || window.location.pathname.startsWith('/staff')) return;

  var DEFAULT_CATEGORIES = {
    saree: ['Kanjivaram Silks', 'Banarasi Silks', 'Organza & Festive', 'Paithani Heritage'],
    blouse: [
      'Bridal & Maggam',
      'Banarasi Brocade',
      'Chikankari & Threadwork',
      'Tussar & Mirror Work',
      'Velvet & Partywear',
    ],
  };

  var STORAGE_KEYS = {
    BAG: 'ananta_couture_bag_v1',
    CATEGORIES: 'ananta_couture_categories_v1',
    HIDDEN_CATEGORIES: 'ananta_couture_hidden_categories_v1',
  };

  var cachedCategories = null;
  var cachedHiddenCategories = [];
  var bootstrapFetchStarted = false;
  var activeOverlay = null;
  var activeCloseFn = null;
  var expandedKeys = {};

  function safeParseArray(raw) {
    try {
      var parsed = raw ? JSON.parse(raw) : null;
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function cleanUniqueList(list, fallback) {
    var seen = {};
    var out = [];
    (Array.isArray(list) ? list : []).forEach(function (val) {
      var trimmed = String(val || '').trim();
      var lower = trimmed.toLowerCase();
      if (trimmed && !seen[lower]) {
        seen[lower] = true;
        out.push(trimmed);
      }
    });
    if (out.length === 0 && Array.isArray(fallback)) {
      return fallback.slice();
    }
    return out;
  }

  function loadLocalCategoriesSnapshot() {
    var hidden = [];
    var cats = {
      saree: DEFAULT_CATEGORIES.saree.slice(),
      blouse: DEFAULT_CATEGORIES.blouse.slice(),
    };
    try {
      var rawHidden = window.localStorage.getItem(STORAGE_KEYS.HIDDEN_CATEGORIES);
      if (rawHidden) {
        hidden = cleanUniqueList(safeParseArray(rawHidden), []);
      }
      var rawCats = window.localStorage.getItem(STORAGE_KEYS.CATEGORIES);
      if (rawCats) {
        var parsedCats = JSON.parse(rawCats);
        if (parsedCats && typeof parsedCats === 'object') {
          cats = {
            saree: cleanUniqueList(parsedCats.saree, DEFAULT_CATEGORIES.saree),
            blouse: cleanUniqueList(parsedCats.blouse, DEFAULT_CATEGORIES.blouse),
          };
        }
      }
    } catch (_) {}
    return { categories: cats, hiddenCategories: hidden };
  }

  function getVisibleSubcategories(type) {
    if (!cachedCategories) {
      var snap = loadLocalCategoriesSnapshot();
      cachedCategories = snap.categories;
      cachedHiddenCategories = snap.hiddenCategories;
    }
    var list = Array.isArray(cachedCategories[type]) ? cachedCategories[type] : DEFAULT_CATEGORIES[type] || [];
    var hiddenSet = {};
    (Array.isArray(cachedHiddenCategories) ? cachedHiddenCategories : []).forEach(function (k) {
      hiddenSet[String(k || '').trim()] = true;
    });
    return list.filter(function (name) {
      return !hiddenSet[type + '::' + String(name || '').trim()];
    });
  }

  function refreshCategoriesFromBootstrap() {
    if (bootstrapFetchStarted) return;
    bootstrapFetchStarted = true;
    if (typeof window.fetch !== 'function') return;
    window
      .fetch('/api/store/bootstrap', { credentials: 'same-origin' })
      .then(function (res) {
        if (!res || !res.ok) return null;
        return res.json();
      })
      .then(function (boot) {
        if (!boot || typeof boot !== 'object') return;
        if (boot.categories && typeof boot.categories === 'object') {
          cachedCategories = {
            saree: cleanUniqueList(boot.categories.saree, DEFAULT_CATEGORIES.saree),
            blouse: cleanUniqueList(boot.categories.blouse, DEFAULT_CATEGORIES.blouse),
          };
        }
        var nextHidden = Array.isArray(boot.hiddenCategories)
          ? boot.hiddenCategories
          : boot.settings && Array.isArray(boot.settings.hiddenCategories)
            ? boot.settings.hiddenCategories
            : null;
        if (nextHidden) {
          cachedHiddenCategories = cleanUniqueList(nextHidden, []);
        }
        if (activeOverlay && !activeOverlay.classList.contains('hidden') && typeof activeCloseFn === 'function') {
          renderDrawerLinks(activeOverlay, activeCloseFn);
        }
      })
      .catch(function () {});
  }

  function buildCategoryChildren() {
    var sareeSubs = getVisibleSubcategories('saree').map(function (name) {
      return {
        label: name,
        href: 'products.html?type=saree&category=' + encodeURIComponent(name),
      };
    });
    var blouseSubs = getVisibleSubcategories('blouse').map(function (name) {
      return {
        label: name,
        href: 'products.html?type=blouse&category=' + encodeURIComponent(name),
      };
    });

    return [
      { label: 'All Categories', href: 'category.html' },
      {
        key: 'cat-saree',
        label: 'Sarees',
        href: 'category.html?type=saree',
        children: sareeSubs,
      },
      {
        key: 'cat-blouse',
        label: 'Blouses',
        href: 'category.html?type=blouse',
        children: blouseSubs,
      },
    ];
  }

  function buildNavSections() {
    return [
      {
        heading: 'Explore Storefront',
        items: [
          {
            key: 'home',
            label: 'Home',
            href: 'index.html',
            icon: 'fa-solid fa-house',
            children: [
              { label: 'Featured Categories', href: 'index.html#featured-categories-section', sectionId: 'featured-categories-section' },
              { label: 'Offer Zone', href: 'index.html#offer-zone-section', sectionId: 'offer-zone-section' },
              { label: 'Experience Neydhal Shorts', href: 'index.html#neydhal-shorts-section', sectionId: 'neydhal-shorts-section' },
              { label: 'New Arrivals', href: 'index.html#new-arrivals-section', sectionId: 'new-arrivals-section' },
              { label: 'Best Selling Products', href: 'index.html#best-sellers-section', sectionId: 'best-sellers-section' },
            ],
          },
          {
            key: 'categories',
            label: 'Categories',
            href: 'category.html',
            icon: 'fa-solid fa-layer-group',
            children: buildCategoryChildren(),
          },
          {
            key: 'new-arrivals',
            label: 'New Arrivals',
            href: 'new-arrivals.html',
            icon: 'fa-solid fa-wand-magic-sparkles',
            children: [
              { label: 'All New Arrivals', href: 'new-arrivals.html' },
              { label: 'New Sarees', href: 'new-arrivals.html?type=saree' },
              { label: 'New Blouses', href: 'new-arrivals.html?type=blouse' },
            ],
          },
          {
            key: 'best-sellers',
            label: 'Best Sellers',
            href: 'best-sellers.html',
            icon: 'fa-solid fa-fire',
            children: [
              { label: 'All Best Sellers', href: 'best-sellers.html' },
              { label: 'Best-Selling Sarees', href: 'best-sellers.html?type=saree' },
              { label: 'Best-Selling Blouses', href: 'best-sellers.html?type=blouse' },
            ],
          },
          {
            key: 'offer-zone',
            label: 'Offer Zone',
            href: 'offer-zone.html',
            icon: 'fa-solid fa-tags',
            children: [
              { label: 'All Offers', href: 'offer-zone.html' },
              { label: 'Saree Offers', href: 'offer-zone.html?type=saree' },
              { label: 'Blouse Offers', href: 'offer-zone.html?type=blouse' },
            ],
          },
          {
            key: 'shorts',
            label: 'Neydhal Shorts',
            href: 'short.html',
            icon: 'fa-solid fa-clapperboard',
          },
          {
            key: 'search',
            label: 'Search',
            href: 'search.html',
            icon: 'fa-solid fa-magnifying-glass',
            children: [
              { label: 'Search All Products', href: 'search.html' },
              { label: 'Search Sarees', href: 'search.html?type=saree' },
              { label: 'Search Blouses', href: 'search.html?type=blouse' },
              { label: 'Search Offers', href: 'search.html?offer=1' },
            ],
          },
        ],
      },
      {
        heading: 'Bag & Account',
        items: [
          { key: 'bag', label: 'My Bag', href: 'search.html?openBag=1', icon: 'fa-solid fa-bag-shopping', action: 'bag' },
          { key: 'wishlist', label: 'Wishlist', href: 'wishlist.html', icon: 'fa-solid fa-heart', badgeType: 'wishlist' },
          { key: 'orders', label: 'My Orders', href: 'my-orders.html', icon: 'fa-solid fa-box' },
          { key: 'place-order', label: 'Place Order', href: 'place-order.html', icon: 'fa-solid fa-receipt' },
          { key: 'account', label: 'My Account', href: 'customer-login.html', icon: 'fa-solid fa-user', dynamicAccount: true },
          {
            key: 'policies',
            label: 'Store Policies',
            href: 'policies.html',
            icon: 'fa-solid fa-file-contract',
            children: [
              { label: 'Terms & Conditions', href: 'policies.html?tab=terms' },
              { label: 'Return & Refund Policy', href: 'policies.html?tab=returns' },
              { label: 'Shipping Policy', href: 'policies.html?tab=shipping' },
              { label: 'Privacy Policy', href: 'policies.html?tab=privacy' },
              { label: 'Account Deletion', href: 'account-deletion.html' },
            ],
          },
        ],
      },
    ];
  }

  function getCurrentLocationInfo() {
    var path = (window.location.pathname || '/').split('/').pop() || 'index.html';
    if (!path || path === '/') path = 'index.html';
    var params = new URLSearchParams(window.location.search || '');
    return {
      file: path.toLowerCase(),
      search: window.location.search || '',
      hash: (window.location.hash || '').toLowerCase(),
      type: String(params.get('type') || '').trim().toLowerCase(),
      category: String(params.get('category') || '').trim().toLowerCase(),
      tab: String(params.get('tab') || '').trim().toLowerCase(),
      offer: String(params.get('offer') || params.get('offer_zone') || '').trim().toLowerCase(),
    };
  }

  function parseHrefParts(href) {
    var raw = String(href || '');
    var hashIdx = raw.indexOf('#');
    var hash = hashIdx >= 0 ? raw.slice(hashIdx).toLowerCase() : '';
    var beforeHash = hashIdx >= 0 ? raw.slice(0, hashIdx) : raw;
    var qIdx = beforeHash.indexOf('?');
    var file = (qIdx >= 0 ? beforeHash.slice(0, qIdx) : beforeHash).toLowerCase();
    var query = qIdx >= 0 ? beforeHash.slice(qIdx + 1) : '';
    var params = new URLSearchParams(query);
    return {
      file: file || 'index.html',
      hash: hash,
      type: String(params.get('type') || '').trim().toLowerCase(),
      category: String(params.get('category') || '').trim().toLowerCase(),
      tab: String(params.get('tab') || '').trim().toLowerCase(),
      offer: String(params.get('offer') || params.get('offer_zone') || '').trim().toLowerCase(),
      hasQuery: Boolean(query),
    };
  }

  function isSubLinkActive(href, loc) {
    var p = parseHrefParts(href);
    if (p.file !== loc.file) return false;
    if (p.hash) return loc.hash === p.hash;
    if (p.tab) return loc.tab === p.tab;
    if (p.offer) return loc.offer === p.offer;
    if (p.category) return loc.category === p.category && (!p.type || loc.type === p.type);
    if (p.type) return loc.type === p.type && !loc.category;
    if (p.file === 'policies.html') return !loc.tab || loc.tab === 'terms';
    return !loc.type && !loc.category && !loc.tab && !loc.offer && !loc.hash;
  }

  function doesNodeMatchLocation(node, loc) {
    if (!node) return false;
    if (!node.action) {
      var p = parseHrefParts(node.href);
      if (p.file === loc.file) {
        if (!p.type && !p.category && !p.tab && !p.offer && !p.hash) return true;
        if (isSubLinkActive(node.href, loc)) return true;
      }
      if (node.key === 'categories' && loc.file === 'products.html') return true;
    }
    if (Array.isArray(node.children)) {
      for (var i = 0; i < node.children.length; i++) {
        if (doesNodeMatchLocation(node.children[i], loc)) return true;
      }
    }
    return false;
  }

  function readLiveBagCount() {
    var headerBadge = document.getElementById('header-bag-count');
    if (headerBadge && headerBadge.textContent) {
      var parsedBadge = parseInt(headerBadge.textContent.trim(), 10);
      if (Number.isFinite(parsedBadge) && parsedBadge >= 0) return parsedBadge;
    }
    try {
      var parsed = safeParseArray(window.localStorage.getItem(STORAGE_KEYS.BAG));
      return parsed.reduce(function (sum, item) {
        return sum + Math.max(0, parseInt(item && item.quantity, 10) || 0);
      }, 0);
    } catch (_) {}
    return 0;
  }

  function readLiveWishlistCount() {
    if (window.NeydhalWishlist && typeof window.NeydhalWishlist.getCount === 'function') {
      return Math.max(0, Number(window.NeydhalWishlist.getCount()) || 0);
    }
    var headerBadge = document.getElementById('header-wishlist-count');
    if (headerBadge && headerBadge.textContent) {
      var parsedBadge = parseInt(headerBadge.textContent.trim(), 10);
      if (Number.isFinite(parsedBadge) && parsedBadge >= 0) return parsedBadge;
    }
    return 0;
  }

  function resolveAccountLink() {
    var headerAccountBtn = document.getElementById('header-account-btn');
    if (headerAccountBtn) {
      var href = headerAccountBtn.getAttribute('href') || 'customer-login.html';
      var labelEl = headerAccountBtn.querySelector('[data-nc-header-account-label]');
      var text = labelEl && labelEl.textContent ? labelEl.textContent.trim() : '';
      return {
        href: href,
        label: text && text.toLowerCase() !== 'login' ? text : 'Sign In / My Account',
      };
    }
    if (
      window.NeydhalAccountBag &&
      typeof window.NeydhalAccountBag.isAuthenticated === 'function' &&
      window.NeydhalAccountBag.isAuthenticated()
    ) {
      return { href: 'my-account.html', label: 'My Account' };
    }
    return { href: 'customer-login.html', label: 'Sign In / My Account' };
  }

  function createDrawerDom() {
    var existing = document.getElementById('nc-nav-drawer');
    if (existing) return existing;

    var overlay = document.createElement('div');
    overlay.id = 'nc-nav-drawer';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'nc-nav-drawer-title');
    overlay.className = 'hidden fixed inset-0 z-50 justify-start bg-stone-950/55 backdrop-blur-xs';

    var panel = document.createElement('div');
    panel.id = 'nc-nav-drawer-panel';
    panel.className =
      'w-[292px] sm:w-[320px] max-w-[85vw] h-full bg-[#FAF7FC] border-r border-stonewarm shadow-2xl flex flex-col transform -translate-x-full transition-transform duration-200 ease-out';

    var topBar = document.createElement('div');
    topBar.className = 'px-4 py-3.5 bg-[#431067] text-white flex items-center justify-between gap-3 border-b border-[#5D1B8C] shrink-0';
    topBar.innerHTML =
      '<a href="index.html" class="inline-flex items-center gap-2.5 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-soft rounded">' +
      '<img src="/assets/aistudio/Polished_Gold_Celtic_Knot_Emblem__1__f63ff82e.png" alt="Neydhal Clothing" class="w-12 h-12 rounded-full bg-white p-1 object-contain shrink-0 ring-2 ring-gold-soft/85 shadow-sm" />' +
      '<div class="min-w-0">' +
      '<h2 id="nc-nav-drawer-title" class="font-display text-xl font-semibold leading-tight truncate">Neydhal Clothing</h2>' +
      '<p class="text-[11px] text-gold-soft/95 truncate">Store Navigation</p>' +
      '</div>' +
      '</a>' +
      '<button id="nc-nav-close-btn" type="button" aria-label="Close navigation menu" class="w-8 h-8 rounded-lg inline-flex items-center justify-center text-white/85 hover:text-white hover:bg-white/15 transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-soft">' +
      '<i class="fa-solid fa-xmark text-base" aria-hidden="true"></i>' +
      '</button>';

    var body = document.createElement('nav');
    body.id = 'nc-nav-drawer-body';
    body.setAttribute('aria-label', 'All Storefront Pages');
    body.className = 'flex-1 overflow-y-auto px-3.5 py-4 space-y-5';

    panel.appendChild(topBar);
    panel.appendChild(body);
    overlay.appendChild(panel);
    document.body.appendChild(overlay);
    return overlay;
  }

  function createIconSpan(iconClass, isActive) {
    var iconWrap = document.createElement('span');
    iconWrap.className =
      'w-7 h-7 rounded-lg ' +
      (isActive ? 'bg-[#431067] text-gold-soft' : 'bg-[#F3ECF8] text-[#431067]') +
      ' inline-flex items-center justify-center shrink-0 text-xs';
    var icon = document.createElement('i');
    icon.className = iconClass;
    icon.setAttribute('aria-hidden', 'true');
    iconWrap.appendChild(icon);
    return iconWrap;
  }

  function wireSamePageAnchor(linkEl, child, loc, closeFn) {
    if (!child.sectionId || loc.file !== 'index.html') return;
    linkEl.addEventListener('click', function (e) {
      var targetEl = document.getElementById(child.sectionId);
      if (targetEl && !targetEl.classList.contains('hidden')) {
        e.preventDefault();
        closeFn();
        setTimeout(function () {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 120);
      }
    });
  }

  function renderSubtree(children, loc, closeFn, depth) {
    var container = document.createElement('div');
    container.className =
      depth === 1
        ? 'ml-4 pl-3 border-l-2 border-[#431067]/15 space-y-1 pt-1 pb-0.5'
        : 'ml-3 pl-2.5 border-l border-[#431067]/15 space-y-0.5 pt-0.5 pb-0.5';

    children.forEach(function (child) {
      var hasNested = Array.isArray(child.children) && child.children.length > 0;
      var activeSelf = isSubLinkActive(child.href, loc);
      var childMatches = hasNested && doesNodeMatchLocation(child, loc);

      if (hasNested) {
        if (typeof expandedKeys[child.key] !== 'boolean') {
          expandedKeys[child.key] = childMatches;
        }
        var isExpanded = Boolean(expandedKeys[child.key]);

        var nestedWrap = document.createElement('div');
        nestedWrap.className = 'space-y-0.5';

        var nestedRow = document.createElement('div');
        nestedRow.className =
          'w-full flex items-center justify-between gap-1 rounded-lg transition-colors ' +
          (activeSelf || childMatches
            ? 'bg-[#F3ECF8]/90 text-[#431067] font-semibold'
            : 'hover:bg-white text-stone-700 hover:text-[#431067] font-medium');

        var nestedLink = document.createElement('a');
        nestedLink.href = child.href;
        nestedLink.className = 'flex-1 min-w-0 flex items-center gap-2 px-2.5 py-1.5 text-xs truncate';
        if (activeSelf) nestedLink.setAttribute('aria-current', 'page');

        var dot = document.createElement('span');
        dot.className =
          'w-1.5 h-1.5 rounded-full shrink-0 ' + (activeSelf || childMatches ? 'bg-[#431067]' : 'bg-[#431067]/40');
        var textSpan = document.createElement('span');
        textSpan.className = 'truncate';
        textSpan.textContent = child.label;

        nestedLink.appendChild(dot);
        nestedLink.appendChild(textSpan);

        var nestedList = renderSubtree(child.children, loc, closeFn, depth + 1);
        nestedList.id = 'nc-nav-sub-' + child.key;
        if (!isExpanded) nestedList.classList.add('hidden');

        var toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');
        toggleBtn.setAttribute('aria-controls', nestedList.id);
        toggleBtn.setAttribute('aria-label', 'Toggle ' + child.label + ' subheadings');
        toggleBtn.className =
          'w-7 h-7 rounded-md inline-flex items-center justify-center shrink-0 text-stone-500 hover:text-[#431067] hover:bg-[#431067]/10 transition-colors cursor-pointer mr-0.5';

        var chev = document.createElement('i');
        chev.className =
          'fa-solid fa-chevron-down text-[9px] transition-transform duration-150 ' + (isExpanded ? 'rotate-180' : '');
        chev.setAttribute('aria-hidden', 'true');
        toggleBtn.appendChild(chev);

        toggleBtn.addEventListener('click', function () {
          var next = !expandedKeys[child.key];
          expandedKeys[child.key] = next;
          nestedList.classList.toggle('hidden', !next);
          toggleBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
          chev.classList.toggle('rotate-180', next);
        });

        nestedRow.appendChild(nestedLink);
        nestedRow.appendChild(toggleBtn);
        nestedWrap.appendChild(nestedRow);
        nestedWrap.appendChild(nestedList);
        container.appendChild(nestedWrap);
      } else {
        var subLink = document.createElement('a');
        subLink.href = child.href;
        subLink.className =
          'w-full flex items-center gap-2 px-2.5 ' +
          (depth > 1 ? 'py-1 text-[11.5px]' : 'py-1.5 text-xs') +
          ' rounded-lg transition-colors ' +
          (activeSelf
            ? 'bg-[#F3ECF8] text-[#431067] font-semibold'
            : 'text-stone-700 hover:text-[#431067] hover:bg-white font-medium');
        if (activeSelf) subLink.setAttribute('aria-current', 'page');

        var subDot = document.createElement('span');
        subDot.className =
          (depth > 1 ? 'w-1 h-1' : 'w-1.5 h-1.5') +
          ' rounded-full shrink-0 ' +
          (activeSelf ? 'bg-[#431067]' : 'bg-stone-300');
        var subText = document.createElement('span');
        subText.className = 'truncate';
        subText.textContent = child.label;

        subLink.appendChild(subDot);
        subLink.appendChild(subText);
        wireSamePageAnchor(subLink, child, loc, closeFn);
        container.appendChild(subLink);
      }
    });

    return container;
  }

  function renderDrawerLinks(overlay, closeFn) {
    var body = overlay.querySelector('#nc-nav-drawer-body');
    if (!body) return;

    var loc = getCurrentLocationInfo();
    var bagCount = readLiveBagCount();
    var wishlistCount = readLiveWishlistCount();
    var accountInfo = resolveAccountLink();
    var sections = buildNavSections();

    body.innerHTML = '';

    sections.forEach(function (sec) {
      var group = document.createElement('div');
      group.className = 'space-y-1.5';

      var title = document.createElement('p');
      title.className = 'px-2.5 text-[10px] font-bold uppercase tracking-[0.16em] text-stone-500';
      title.textContent = sec.heading;
      group.appendChild(title);

      var list = document.createElement('div');
      list.className = 'space-y-1';

      sec.items.forEach(function (item) {
        var resolvedHref = item.dynamicAccount ? accountInfo.href : item.href;
        var resolvedLabel = item.dynamicAccount ? accountInfo.label : item.label;
        var hasChildren = Array.isArray(item.children) && item.children.length > 0;
        var targetFile = parseHrefParts(resolvedHref).file;
        var isExactActive = !item.action && targetFile === loc.file;
        var branchActive = !item.action && (isExactActive || doesNodeMatchLocation(item, loc));

        if (hasChildren) {
          if (typeof expandedKeys[item.key] !== 'boolean') {
            expandedKeys[item.key] = branchActive;
          }
          var isExpanded = Boolean(expandedKeys[item.key]);

          var itemWrap = document.createElement('div');
          itemWrap.className = 'space-y-0.5';

          var rowCard = document.createElement('div');
          rowCard.className = branchActive
            ? 'w-full flex items-center justify-between gap-1 rounded-xl bg-[#F3ECF8] text-[#431067] border border-[#431067]/25 font-semibold text-sm shadow-2xs transition-colors'
            : 'w-full flex items-center justify-between gap-1 rounded-xl bg-white/80 hover:bg-white text-stone-800 hover:text-[#431067] border border-stonewarm/70 hover:border-[#431067]/25 font-medium text-sm transition-colors';

          var linkEl = document.createElement('a');
          linkEl.href = resolvedHref;
          linkEl.className = 'flex-1 min-w-0 flex items-center gap-3 pl-3 py-2.5 pr-1';
          if (isExactActive && !loc.hash && !loc.type && !loc.tab && !loc.offer) {
            linkEl.setAttribute('aria-current', 'page');
          }

          var labelSpan = document.createElement('span');
          labelSpan.className = 'truncate';
          labelSpan.textContent = resolvedLabel;

          linkEl.appendChild(createIconSpan(item.icon, branchActive));
          linkEl.appendChild(labelSpan);

          var subTree = renderSubtree(item.children, loc, closeFn, 1);
          subTree.id = 'nc-nav-group-' + item.key;
          if (!isExpanded) subTree.classList.add('hidden');

          var expandBtn = document.createElement('button');
          expandBtn.type = 'button';
          expandBtn.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');
          expandBtn.setAttribute('aria-controls', subTree.id);
          expandBtn.setAttribute('aria-label', 'Toggle ' + resolvedLabel + ' subheadings');
          expandBtn.className =
            'w-9 h-9 mr-1 rounded-lg inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer ' +
            (branchActive
              ? 'text-[#431067] hover:bg-[#431067]/10'
              : 'text-stone-400 hover:text-[#431067] hover:bg-[#F3ECF8]');

          var chevIcon = document.createElement('i');
          chevIcon.className =
            'fa-solid fa-chevron-down text-[11px] transition-transform duration-150 ' + (isExpanded ? 'rotate-180' : '');
          chevIcon.setAttribute('aria-hidden', 'true');
          expandBtn.appendChild(chevIcon);

          expandBtn.addEventListener('click', function () {
            var next = !expandedKeys[item.key];
            expandedKeys[item.key] = next;
            subTree.classList.toggle('hidden', !next);
            expandBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
            chevIcon.classList.toggle('rotate-180', next);
          });

          rowCard.appendChild(linkEl);
          rowCard.appendChild(expandBtn);
          itemWrap.appendChild(rowCard);
          itemWrap.appendChild(subTree);
          list.appendChild(itemWrap);
          return;
        }

        var rowEl;
        if (item.action === 'bag') {
          var pageBagBtn = document.getElementById('open-bag-btn');
          var hasInlineBagDrawer = pageBagBtn && pageBagBtn.tagName === 'BUTTON' && document.getElementById('bag-drawer');
          if (hasInlineBagDrawer) {
            rowEl = document.createElement('button');
            rowEl.type = 'button';
            rowEl.addEventListener('click', function () {
              closeFn();
              setTimeout(function () {
                pageBagBtn.click();
              }, 80);
            });
          } else {
            rowEl = document.createElement('a');
            rowEl.href = resolvedHref;
          }
        } else {
          rowEl = document.createElement('a');
          rowEl.href = resolvedHref;
        }

        rowEl.className = isExactActive
          ? 'w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl bg-[#F3ECF8] text-[#431067] border border-[#431067]/25 font-semibold text-sm shadow-2xs transition-colors'
          : 'w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl bg-white/80 hover:bg-white text-stone-800 hover:text-[#431067] border border-stonewarm/70 hover:border-[#431067]/25 font-medium text-sm transition-colors';

        if (isExactActive) {
          rowEl.setAttribute('aria-current', 'page');
        }

        var left = document.createElement('span');
        left.className = 'inline-flex items-center gap-3 min-w-0';
        var textEl = document.createElement('span');
        textEl.className = 'truncate';
        textEl.textContent = resolvedLabel;
        left.appendChild(createIconSpan(item.icon, isExactActive));
        left.appendChild(textEl);
        rowEl.appendChild(left);

        if (item.action === 'bag') {
          var bagPill = document.createElement('span');
          bagPill.className =
            bagCount > 0
              ? 'min-w-[22px] h-[22px] px-1.5 rounded-full bg-[#431067] text-white text-[11px] font-bold inline-flex items-center justify-center tabular-nums'
              : 'min-w-[22px] h-[22px] px-1.5 rounded-full bg-stone-200 text-stone-600 text-[11px] font-semibold inline-flex items-center justify-center tabular-nums';
          bagPill.textContent = String(bagCount);
          rowEl.appendChild(bagPill);
        } else if (item.badgeType === 'wishlist' && wishlistCount > 0) {
          var wishPill = document.createElement('span');
          wishPill.className =
            'min-w-[22px] h-[22px] px-1.5 rounded-full bg-[#431067] text-white text-[11px] font-bold inline-flex items-center justify-center tabular-nums';
          wishPill.textContent = String(wishlistCount);
          rowEl.appendChild(wishPill);
        } else {
          var chev = document.createElement('i');
          chev.className =
            'fa-solid fa-chevron-right text-[10px] ' + (isExactActive ? 'text-[#431067]' : 'text-stone-400');
          chev.setAttribute('aria-hidden', 'true');
          rowEl.appendChild(chev);
        }

        list.appendChild(rowEl);
      });

      group.appendChild(list);
      body.appendChild(group);
    });
  }

  function initStorefrontNavDrawer() {
    var menuBtn = document.getElementById('nc-header-menu-btn');
    if (!menuBtn || menuBtn.getAttribute('data-nc-nav-bound') === '1') return;
    menuBtn.setAttribute('data-nc-nav-bound', '1');

    var overlay = createDrawerDom();
    var panel = overlay.querySelector('#nc-nav-drawer-panel');
    var closeBtn = overlay.querySelector('#nc-nav-close-btn');
    var previousOverflow = '';

    function closeDrawer() {
      if (overlay.classList.contains('hidden')) return;
      if (panel) panel.classList.add('-translate-x-full');
      menuBtn.setAttribute('aria-expanded', 'false');
      setTimeout(function () {
        overlay.classList.add('hidden');
        overlay.classList.remove('flex');
        document.body.style.overflow = previousOverflow;
      }, 180);
    }

    activeOverlay = overlay;
    activeCloseFn = closeDrawer;

    function openDrawer() {
      renderDrawerLinks(overlay, closeDrawer);
      refreshCategoriesFromBootstrap();
      previousOverflow = document.body.style.overflow || '';
      overlay.classList.remove('hidden');
      overlay.classList.add('flex');
      document.body.style.overflow = 'hidden';
      menuBtn.setAttribute('aria-expanded', 'true');
      requestAnimationFrame(function () {
        if (panel) panel.classList.remove('-translate-x-full');
      });
      if (closeBtn) closeBtn.focus();
    }

    menuBtn.addEventListener('click', function () {
      if (overlay.classList.contains('hidden')) openDrawer();
      else closeDrawer();
    });

    if (closeBtn) {
      closeBtn.addEventListener('click', closeDrawer);
    }

    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) closeDrawer();
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !overlay.classList.contains('hidden')) {
        closeDrawer();
        menuBtn.focus();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initStorefrontNavDrawer);
  } else {
    initStorefrontNavDrawer();
  }
})();
