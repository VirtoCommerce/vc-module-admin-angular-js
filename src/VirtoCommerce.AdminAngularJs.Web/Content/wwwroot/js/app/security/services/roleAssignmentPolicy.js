// Which roles the signed-in user may assign or remove, read from the scopes of the permission
// platform:security:update:role in the user's own roles (the platform checks the same rules on save):
// RoleScope - only these roles (by name); AccountTypeScope - only for users of these account types.
// A role is allowed when one grant of the permission allows it for every account type involved.
// Another user's account (profile, password, lock, delete) may be managed only when every role it has could be assigned
// to it, and an administrator account only with platform:security:update:administrator; the own account always.
angular.module('platformWebApp')
    .factory('platformWebApp.roleAssignmentPolicy', ['$http', '$q', 'platformWebApp.authService', function ($http, $q, authService) {
        var permissionName = 'platform:security:update:role';

        function scopeValues(grant, type) {
            return _.map(_.filter(grant.assignedScopes || [], function (x) {
                return (x.type || '').toLowerCase() === type.toLowerCase();
            }), function (x) { return (x.scope || '').toLowerCase(); });
        }

        function createPolicy(isAdministrator, grants, currentUserName, canManageAdministrators) {
            var policy = {
                canAssignAny: isAdministrator || grants.length > 0,
                isAssignable: function (roleName, accountTypes) {
                    if (isAdministrator) {
                        return true;
                    }

                    var name = (roleName || '').toLowerCase();
                    var types = _.map(_.compact(accountTypes), function (x) { return x.toLowerCase(); });
                    if (!types.length) {
                        types = ['customer'];
                    }

                    return _.any(grants, function (grant) {
                        var roles = scopeValues(grant, 'RoleScope');
                        var accountTypeScopes = scopeValues(grant, 'AccountTypeScope');
                        return (!roles.length || _.contains(roles, name)) &&
                            (!accountTypeScopes.length || _.all(types, function (t) { return _.contains(accountTypeScopes, t); }));
                    });
                },
                // the same rule as the platform's IUserAccessChangeAuthorizer.GetUserManagementDenialReasons
                canManage: function (account) {
                    if (isAdministrator || !account) {
                        return true;
                    }

                    if (currentUserName && (account.userName || '').toLowerCase() === currentUserName.toLowerCase()) {
                        return true;
                    }

                    if (account.isAdministrator) {
                        return !!canManageAdministrators;
                    }

                    var roleNames = _.compact(_.map(account.roles || [], function (x) { return x && x.name; }));
                    return _.all(roleNames, function (name) { return policy.isAssignable(name, [account.userType]); });
                }
            };
            return policy;
        }

        function load() {
            return $http.get('api/platform/security/currentuser').then(function (current) {
                if (current.data.isAdministrator) {
                    return createPolicy(true, [], current.data.userName, true);
                }

                var canManageAdministrators = authService.checkPermission('platform:security:update:administrator');

                return $http.get('api/platform/security/users/' + encodeURIComponent(current.data.userName)).then(function (user) {
                    var grants = _.filter(_.flatten(_.map(user.data.roles || [], function (x) { return x.permissions || []; })), function (x) {
                        return x.name === permissionName;
                    });
                    return createPolicy(false, grants, current.data.userName, canManageAdministrators);
                });
            }).catch(function () {
                // Without the details, show everything: the platform still refuses what is not allowed
                return createPolicy(true, []);
            });
        }

        return {
            permissionName: permissionName,
            load: load
        };
    }]);
