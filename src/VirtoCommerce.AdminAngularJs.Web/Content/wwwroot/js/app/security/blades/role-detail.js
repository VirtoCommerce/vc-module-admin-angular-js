angular.module('platformWebApp').controller('platformWebApp.roleDetailController', ['$q', '$scope', '$translate', 'platformWebApp.bladeNavigationService', 'platformWebApp.roles', 'platformWebApp.dialogService', 'platformWebApp.permissionScopeResolver', function ($q, $scope, $translate, bladeNavigationService, roles, dialogService, permissionScopeResolver) {
    var blade = $scope.blade;
    blade.updatePermission = blade.isNew ? 'platform:security:roles:create' : 'platform:security:roles:update';
    var promise = roles.queryPermissions({ take: 10000 }).$promise;

    blade.refresh = function (parentRefresh) {
        if (blade.isNew) {
            initializeBlade({});
        } else {
            roles.get({ roleName: blade.data.name }, function (role) {
                initializeBlade(role);
                if (parentRefresh && blade.parentBlade.refresh) {
                    blade.parentBlade.refresh();
                }
            });
        }
    }

    function initializeBlade(role) {
        blade.selectedAll = false;
        blade.currentEntity = angular.copy(role);
        blade.origEntity = role;

        if (blade.isNew) {
            promise.then(function (promiseData) {
                blade.isLoading = false;
                blade.currentEntities = _.groupBy(promiseData, 'groupName');

                blade.currentEntities = Object.keys(blade.currentEntities).sort().reduce(
                    (obj, key) => {
                        obj[key] = blade.currentEntities[key];
                        return obj;
                    },
                    {}
                );
            });
        } else {
            blade.isLoading = false;
        }
    }

    function isDirty() {
        return !angular.equals(blade.currentEntity, blade.origEntity) && blade.hasUpdatePermission();
    }

    function canSave() {
        return isDirty() && $scope.formScope && $scope.formScope.$valid;
    }

    $scope.saveChanges = function () {
        blade.isLoading = true;

        if (blade.isNew) {
            var values = _.flatten(_.values(blade.currentEntities), true);
            blade.currentEntity.permissions = _.where(values, { isChecked: true });
        }

        angular.copy(blade.currentEntity, blade.origEntity);
        var action = blade.isNew ? roles.create : roles.update;
        action(blade.currentEntity, function (result) {
            if (result.succeeded) {
                if (blade.isNew) {
                    blade.parentBlade.refresh();
                    blade.parentBlade.selectNode(blade.currentEntity);
                    blade.data = {};
                }
                blade.data.name = blade.currentEntity.name;
                blade.refresh(true);
            }
            else {
                bladeNavigationService.setError(result.errors.join(' '), blade);
            }
        }, function (error) {
            bladeNavigationService.setError(error, blade);
        });
    };

    // No scope means everything: say so, and with several scope types name each one, so a type left empty reads "all".
    // A scope type without values (a toggle, e.g. "only orders I am responsible for") is named only when it is on, and a
    // saved scope of a type the permission no longer offers is still listed, so the line never claims "all" over a limit.
    var summaryCache = {};
    $scope.scopesSummary = function (permission) {
        var key = permission.name + '|' + angular.toJson(_.map(permission.assignedScopes || [], function (x) { return [x.type, x.scope, x.label]; }));
        if (!summaryCache.hasOwnProperty(key)) {
            summaryCache[key] = buildScopesSummary(permission);
        }
        return summaryCache[key];
    };

    function scopeTypeName(type) {
        var resolved = type ? permissionScopeResolver.resolve(type) : null;
        var shortKey = resolved && resolved.title ? resolved.title.replace(/\.title$/, '.short') : null;
        if (shortKey && $translate.instant(shortKey) !== shortKey) {
            return $translate.instant(shortKey);
        }
        return (type || '').replace(/Scope$/, '').replace(/([a-z])([A-Z])/g, '$1 $2');
    }

    function buildScopesSummary(permission) {
        var assigned = permission.assignedScopes || [];
        if (!assigned.length) {
            return $translate.instant('platform.blades.role-detail.labels.scopes-not-limited');
        }
        var lower = function (t) { return (t || '').toLowerCase(); };
        var value = function (x) { return x.label || x.scope; };
        var available = permission.availableScopes || [];
        var types = _.uniq(_.map(available, function (a) { return lower(a.type); }));
        var extraTypes = _.uniq(_.map(_.filter(assigned, function (x) { return !_.contains(types, lower(x.type)); }), function (x) { return x.type; }));
        var parts = [];
        _.each(available, function (a) {
            var mine = _.filter(assigned, function (x) { return lower(x.type) === lower(a.type); });
            var resolved = a.type ? permissionScopeResolver.resolve(a.type) : null;
            var isToggle = !(resolved && resolved.selectFn);
            var values = _.compact(_.map(mine, value));
            if (isToggle) {
                if (mine.length) { parts.push(scopeTypeName(a.type)); }
            } else if (available.length === 1 && !extraTypes.length) {
                parts.push(values.length ? values.join(', ') : scopeTypeName(a.type));
            } else {
                parts.push(scopeTypeName(a.type) + ': ' + (values.length ? values.join(', ') : $translate.instant('platform.blades.role-detail.labels.scope-all')));
            }
        });
        _.each(extraTypes, function (type) {
            var values = _.compact(_.map(_.filter(assigned, function (x) { return lower(x.type) === lower(type); }), value));
            parts.push(values.length ? scopeTypeName(type) + ': ' + values.join(', ') : scopeTypeName(type));
        });
        return parts.join(' · ');
    }

    $scope.selectNode = function (node) {
        if (_.any(node.availableScopes)) {
            $scope.selectedNodeId = node.id;
            var newBlade = {
                id: 'permissionScopes',
                permission: node,
                title: node.name,
                subtitle: 'platform.blades.permission-scopes.subtitle',
                controller: 'platformWebApp.permissionScopesController',
                template: '$(Platform)/Scripts/app/security/blades/permission-scopes.tpl.html'
            };
            bladeNavigationService.showBlade(newBlade, blade);
        }
    };

    $scope.setForm = function (form) {
        $scope.formScope = form;
    }

    blade.onClose = function (closeCallback) {
        bladeNavigationService.showConfirmationIfNeeded(isDirty(), canSave(), blade, $scope.saveChanges, closeCallback, "platform.dialogs.role-save.title", "platform.dialogs.role-save.message");
    };

    $scope.toggleAll = function () {
        blade.selectedAll = !blade.selectedAll;
        angular.forEach(blade.currentEntity.permissions, function (item) {
            item.$selected = blade.selectedAll;
        });
    };

    function isItemsChecked() {
        return blade.currentEntity && _.any(blade.currentEntity.permissions, function (x) { return x.$selected; });
    }

    function deleteChecked() {
        _.each(blade.currentEntity.permissions.slice(), function (x) {
            if (x.$selected) {
                blade.currentEntity.permissions.splice(blade.currentEntity.permissions.indexOf(x), 1);
            }
        });
        blade.selectedAll = false;
    }

    $scope.delete = function (index) {
        blade.currentEntity.permissions.splice(index, 1);
    };

    blade.headIcon = 'fas fa-key';

    function initializeToolbar() {
        if (!blade.isNew) {
            blade.toolbarCommands = [
                {
                    name: "platform.commands.save",
                    icon: 'fas fa-save',
                    executeMethod: $scope.saveChanges,
                    canExecuteMethod: canSave,
                    permission: blade.updatePermission
                },
                {
                    name: "platform.commands.reset",
                    icon: 'fa fa-undo',
                    executeMethod: function () {
                        angular.copy(blade.origEntity, blade.currentEntity);
                    },
                    canExecuteMethod: isDirty,
                    permission: blade.updatePermission
                },
                {
                    name: "platform.commands.assign", icon: 'fas fa-plus',
                    executeMethod: function () {
                        var newBlade = {
                            id: 'listItemChildChild',
                            promise: promise,
                            title: blade.title,
                            subtitle: 'platform.blades.role-permissions.subtitle',
                            controller: 'platformWebApp.rolePermissionsController',
                            template: '$(Platform)/Scripts/app/security/blades/role-permissions.tpl.html'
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
        }
    }

    // actions on load
    initializeToolbar();
    blade.refresh(false);
}]);
