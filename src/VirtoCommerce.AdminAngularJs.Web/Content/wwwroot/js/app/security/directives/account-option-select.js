// A select of account options ({ key, value } items from platformWebApp.accountOptions). A value that is not among the
// items, or no items at all, shows the value itself: the field still shows what the account has.
angular.module('platformWebApp')
    .directive('vaAccountOptionSelect', function () {
        return {
            restrict: 'E',
            templateUrl: '$(Platform)/Scripts/app/security/directives/account-option-select.tpl.html',
            replace: true,
            scope: {
                items: '=',
                ngModel: '=',
                label: '=?',
                placeholder: '=?',
                disabled: '=?',
                allowClear: '@?'
            }
        };
    });
