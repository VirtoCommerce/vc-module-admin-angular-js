angular.module('platformWebApp')
    /**
     * Shows the security check (captcha) the platform asked for and returns the token, or null when the user closes it.
     * Only the provider the platform named is loaded, and only when a check is needed. Checks are shown one at a time.
     */
    .factory('platformWebApp.captchaChallengeService', ['$q', '$rootScope', '$compile', '$document', '$timeout', '$translate', 'platformWebApp.themeService',
        function ($q, $rootScope, $compile, $document, $timeout, $translate, themeService) {
            var scripts = {};
            var pending = $q.resolve();

            var template =
                '<div class="vc-captcha" role="dialog" aria-modal="true" aria-labelledby="vc-captcha-title">' +
                '  <div class="vc-captcha__backdrop" ng-click="cancel()"></div>' +
                '  <div class="vc-captcha__dialog">' +
                '    <div class="vc-captcha__head">' +
                '      <h2 class="vc-captcha__title" id="vc-captcha-title">{{ \'platform.captcha.title\' | translate }}</h2>' +
                '      <button type="button" class="vc-captcha__close" ng-click="cancel()" aria-label="{{ \'platform.captcha.close\' | translate }}">&times;</button>' +
                '    </div>' +
                '    <p class="vc-captcha__text">{{ \'platform.captcha.text\' | translate }}</p>' +
                // The live regions stay while empty: screen readers announce only what changes inside an existing one
                '    <div class="vc-captcha__messages" tabindex="-1">' +
                '      <div role="status">' +
                '        <div class="vc-loader" ng-if="loading"><div class="vc-loader__text">{{ \'platform.captcha.loading\' | translate }}</div><div class="vc-loader__line"></div></div>' +
                '      </div>' +
                '      <div role="alert">' +
                '        <div class="vc-alert vc-alert--error" ng-if="failed">' +
                '          <svg class="vc-alert__icon"><use href="/images/error.svg#icon"></use></svg>' +
                '          <div class="vc-alert__text">{{ \'platform.captcha.load-error\' | translate }} <a href="" class="vc-link" ng-click="retry()">{{ \'platform.captcha.retry\' | translate }}</a></div>' +
                '        </div>' +
                '      </div>' +
                '    </div>' +
                '    <div class="vc-captcha__simulator" ng-if="isSimulator">' +
                '      <button type="button" class="vc-button vc-button--outlined vc-captcha__simulator-button" ng-click="pass()">{{ \'platform.captcha.simulator-button\' | translate }}</button>' +
                '      <div class="vc-captcha__note">{{ \'platform.captcha.simulator-note\' | translate }}</div>' +
                '    </div>' +
                '    <div class="vc-captcha__widget" ng-show="!isSimulator && !failed"></div>' +
                '    <div class="vc-captcha__buttons">' +
                '      <button type="button" class="vc-button vc-button--outlined vc-captcha__cancel" ng-click="cancel()">{{ \'platform.captcha.cancel\' | translate }}</button>' +
                '    </div>' +
                '  </div>' +
                '</div>';

            function loadScript(src) {
                if (!scripts[src]) {
                    scripts[src] = $q(function (resolve, reject) {
                        var script = document.createElement('script');
                        script.src = src;
                        script.async = true;
                        script.onload = resolve;
                        script.onerror = function () {
                            delete scripts[src];
                            script.remove();
                            reject();
                        };
                        document.head.appendChild(script);
                    });
                }
                return scripts[src];
            }

            function renderWidget(container, challenge, callbacks) {
                var language = $translate.use() || 'en';
                var options = {
                    sitekey: challenge.siteKey,
                    theme: themeService.isDark() ? 'dark' : 'light',
                    callback: callbacks.onToken,
                    'expired-callback': callbacks.onExpired,
                    'error-callback': callbacks.onError
                };

                switch (challenge.provider) {
                    case 'Turnstile':
                        return loadScript('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit').then(function () {
                            var id = window.turnstile.render(container, angular.extend(options, { action: challenge.action, language: language }));
                            return function () { window.turnstile.remove(id); };
                        });
                    case 'HCaptcha':
                        // One script for every language: the language goes to the widget
                        return loadScript('https://js.hcaptcha.com/1/api.js?render=explicit').then(function () {
                            var id = window.hcaptcha.render(container, angular.extend(options, { hl: language }));
                            return function () { window.hcaptcha.remove(id); };
                        });
                    case 'ReCaptchaV3':
                        return loadScript('https://www.google.com/recaptcha/api.js?render=' + encodeURIComponent(challenge.siteKey)).then(function () {
                            return $q(function (resolve) { window.grecaptcha.ready(resolve); });
                        }).then(function () {
                            return window.grecaptcha.execute(challenge.siteKey, { action: challenge.action });
                        }).then(callbacks.onToken);
                    case 'Altcha':
                        // Part of our own bundles, loaded only when this provider is used. High priority: the browser holds back other scripts while analytics does not answer
                        return $q.when(import(/* webpackFetchPriority: "high" */ '../../../../src/js/altcha.js')).then(function (altcha) {
                            return altcha.renderAltcha(container, challenge, language, callbacks);
                        });
                    default:
                        return $q.reject();
                }
            }

            function show(challenge) {
                var deferred = $q.defer();
                var scope = $rootScope.$new(true);
                var previousFocus = document.activeElement;
                var element = $compile(template)(scope);
                $document.find('body').append(element);

                scope.isSimulator = challenge.provider === 'Simulator';

                var removeWidget = angular.noop;
                var finished = false;

                // The page behind the dialog is out of reach for the keyboard and screen readers while the check is open
                var inertElements = Array.prototype.filter.call(document.body.children, function (child) {
                    return child !== element[0] && !child.inert;
                });
                inertElements.forEach(function (child) { child.inert = true; });

                // Escape closes the check wherever the focus is, also inside the provider's frame-less widget parts
                function onKeydown(event) {
                    if (event.key === 'Escape') {
                        scope.$evalAsync(scope.cancel);
                    }
                }
                document.addEventListener('keydown', onKeydown);

                function finish(token) {
                    if (finished) {
                        return;
                    }
                    finished = true;
                    document.removeEventListener('keydown', onKeydown);
                    inertElements.forEach(function (child) { child.inert = false; });
                    try {
                        removeWidget();
                    } catch (e) {
                        // the provider may already have removed it
                    }
                    deferred.resolve(token || null);
                    element.remove();
                    scope.$destroy();
                    if (previousFocus && previousFocus.focus) {
                        previousFocus.focus();
                    }
                }

                scope.cancel = function () { finish(null); };

                // Simulator tokens are accepted only when the platform enables the Simulator in its settings
                scope.pass = function () { finish('pass:' + Date.now().toString(36) + Math.random().toString(36).slice(2)); };

                scope.render = function () {
                    var container = element[0].querySelector('.vc-captcha__widget');
                    container.innerHTML = '';
                    scope.failed = false;
                    scope.loading = true;
                    try {
                        removeWidget();
                    } catch (e) {
                        // already gone
                    }
                    removeWidget = angular.noop;
                    renderWidget(container, challenge, {
                        onToken: function (token) { scope.$evalAsync(function () { finish(token); }); },
                        onExpired: function () { scope.$evalAsync(scope.render); },
                        onError: function () { scope.$evalAsync(function () { scope.failed = true; }); }
                    }).then(function (remove) {
                        if (finished && angular.isFunction(remove)) {
                            remove();
                        } else if (angular.isFunction(remove)) {
                            removeWidget = remove;
                        }
                    }).catch(function () {
                        scope.failed = true;
                    }).finally(function () {
                        scope.loading = false;
                    });
                };

                scope.retry = function () {
                    // The link disappears with the error: the focus stays in the dialog, next to the loading message
                    element[0].querySelector('.vc-captcha__messages').focus();
                    scope.render();
                };

                $timeout(function () {
                    var cancelButton = element[0].querySelector('.vc-captcha__cancel');
                    if (cancelButton) {
                        cancelButton.focus();
                    }
                    if (!scope.isSimulator) {
                        scope.render();
                    }
                });

                return deferred.promise;
            }

            return {
                request: function (challenge) {
                    if (!challenge || !challenge.siteKey) {
                        return $q.resolve(null);
                    }
                    var result = pending.then(function () { return show(challenge); });
                    pending = result.catch(angular.noop);
                    return result;
                }
            };
        }])
    /**
     * When the platform refuses a request for a captcha (403 CAPTCHA_REQUIRED or CAPTCHA_INVALID with the widget to show),
     * shows the check and repeats the request once with the token. The back office sign-in and password reset get it this way.
     */
    .factory('platformWebApp.captchaInterceptor', ['$q', '$injector', 'platformWebApp.urlHelper', function ($q, $injector, urlHelper) {
        var retryableCodes = ['CAPTCHA_REQUIRED', 'CAPTCHA_INVALID'];

        return {
            responseError: function (rejection) {
                var data = rejection && rejection.data;
                var code = data && typeof data.code === 'string' ? data.code.toUpperCase() : null;
                var config = rejection && rejection.config;

                // Another host can't ask for the platform's check, nor get its token
                if (!config || config.captchaRetried || !urlHelper.isLocalUrl(config.url) || retryableCodes.indexOf(code) < 0 || !data.captcha) {
                    return $q.reject(rejection);
                }

                return $injector.get('platformWebApp.captchaChallengeService').request(data.captcha).then(function (token) {
                    if (!token) {
                        return $q.reject(rejection);
                    }
                    config.captchaRetried = true;
                    config.headers = angular.extend({}, config.headers, { 'X-Captcha-Token': token });
                    return $injector.get('$http')(config);
                });
            }
        };
    }])
    .config(['$httpProvider', function ($httpProvider) {
        // Response interceptors run in reverse order: this one sees the refusal before the generic error handler
        $httpProvider.interceptors.push('platformWebApp.captchaInterceptor');
    }]);
