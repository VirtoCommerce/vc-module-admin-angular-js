angular.module('platformWebApp')
    .controller('platformWebApp.accountRolesListController', ['$scope', 'platformWebApp.bladeNavigationService', 'platformWebApp.dialogService', 'platformWebApp.roleAssignmentPolicy', function ($scope, bladeNavigationService, dialogService, roleAssignmentPolicy) {
        var blade = $scope.blade;
        blade.updatePermission = roleAssignmentPolicy.permissionName;

        // A role may be removed only when the signed-in user may assign it: see roleAssignmentPolicy
        var policy = null;
        roleAssignmentPolicy.load().then(function (result) { policy = result; });

        function isRemovable(role) {
            return !policy || policy.canAssignRole(role, [blade.currentEntity && blade.currentEntity.userType]);
        }

        $scope.isRemovable = isRemovable;

        function initializeBlade(data) {
            blade.currentEntity = data;
            blade.currentEntities = data.roles;
            blade.isLoading = false;
        }

        blade.selectNode = function (node) {
            $scope.selectedNodeId = node.id;

            var newBlade = {
                id: 'roleDetails',
                data: node,
                title: node.name,
                subtitle: 'platform.blades.role-detail.subtitle',
                controller: 'platformWebApp.roleDetailController',
                template: '$(Platform)/Scripts/app/security/blades/role-detail.tpl.html'
            };

            bladeNavigationService.showBlade(newBlade, blade);
        };

        function isItemsChecked() {
            var selected = _.filter(blade.currentEntities, function (x) { return x.$selected; });
            return selected.length > 0 && _.all(selected, isRemovable);
        }

        function deleteChecked() {
            _.each(blade.currentEntities.slice(), function (x) {
                if (x.$selected) {
                    blade.currentEntities.splice(blade.currentEntities.indexOf(x), 1);
                }
            });
        }

        $scope.delete = function (index) {
            if (isRemovable(blade.currentEntities[index])) {
                blade.currentEntities.splice(index, 1);
            }
        };

        blade.headIcon = 'fas fa-key';

        blade.toolbarCommands = [
            {
                name: "platform.commands.assign", icon: 'fas fa-plus',
                executeMethod: function () {
                    var newBlade = {
                        id: "accountChildBladeChild",
                        title: blade.title,
                        subtitle: 'platform.blades.account-roles.subtitle',
                        controller: 'platformWebApp.accountRolesController',
                        template: '$(Platform)/Scripts/app/security/blades/account-roles.tpl.html'
                    };

                    bladeNavigationService.showBlade(newBlade, $scope.blade);
                },
                canExecuteMethod: function () {
                    return true;
                },
                permission: blade.updatePermission
            },
            {
                name: "platform.commands.remove", icon: 'fas fa-trash-alt',
                executeMethod: function () {
                    deleteChecked();
                },
                canExecuteMethod: function () {
                    return isItemsChecked();
                },
                permission: blade.updatePermission
            }
        ];

        $scope.$watch('blade.parentBlade.currentEntity', initializeBlade);
        $scope.$watch('blade.currentEntity.roles', function (data) {
            _.each(data, function (x) { x.$selected = false });
            blade.currentEntities = data;
        });

        // on load:
        // $scope.$watch('blade.parentBlade.currentEntity' gets fired
    }]);
