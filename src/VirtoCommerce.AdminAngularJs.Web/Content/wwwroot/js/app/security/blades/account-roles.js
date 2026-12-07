angular.module('platformWebApp')
    .controller('platformWebApp.accountRolesController', ['$scope', 'platformWebApp.bladeNavigationService', 'platformWebApp.dialogService', 'platformWebApp.roles', 'platformWebApp.userManagementOptions', function ($scope, bladeNavigationService, dialogService, roles, userManagementOptions) {
        var blade = $scope.blade;
        blade.headIcon = 'fas fa-key';

        var pageSize = 100;

        // Page by page: the platform rejects searches whose skip + take exceeds Crud:MaxResultWindow
        function loadAllRoles(skip, loadedRoles, callback) {
            roles.search({ skip: skip, take: pageSize }, function (result) {
                var allRoles = loadedRoles.concat(result.results);
                if (result.results.length === pageSize && allRoles.length < result.totalCount) {
                    loadAllRoles(skip + pageSize, allRoles, callback);
                } else {
                    callback(allRoles);
                }
            });
        }

        function initializeBlade(data) {
            blade.data = data;
            userManagementOptions.load(data.id, data.userType).then(function (options) {
                loadAllRoles(0, [], function (loadedRoles) {
                    var allRoles = angular.copy(loadedRoles);
                    // only the roles the signed-in user may assign to this account
                    blade.currentEntities = _.filter(allRoles, function (x) {
                        return _.all(data.roles, function (curr) { return curr.id !== x.id; }) &&
                            userManagementOptions.isAssignable(options, x.name);
                    });
                    blade.isLoading = false;
                });
            });
        }

        $scope.cancelChanges = function () {
            $scope.bladeClose();
        };

        $scope.isValid = function () {
            return _.any(blade.currentEntities, function (x) { return x.$selected; });
        };

        $scope.saveChanges = function () {
            blade.data.roles = _.union(blade.data.roles, _.where(blade.currentEntities, { $selected: true }));
            $scope.bladeClose();
        };

        $scope.$watch('blade.parentBlade.currentEntity', initializeBlade);

        // on load:
        // $scope.$watch('blade.parentBlade.currentEntity' gets fired
    }]);
