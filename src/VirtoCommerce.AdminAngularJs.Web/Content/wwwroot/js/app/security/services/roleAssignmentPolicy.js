// Which roles the signed-in user may assign or remove, and whose account it may manage: the rules the platform checks on
// save (IUserSecurityChangeAuthorizer, IUserAccountManagementAuthorizer).
// - platform:security:update:role in one role of the signed-in user allows a role: RoleScope limits the roles (by name),
//   AccountTypeScope the account types of the users. The scopes of different roles are not combined.
// - A role that has user management permissions (userManagementPermissions) also needs the signed-in user to have them
//   at least as widely.
// - Another user's account (profile, password, lock, delete) may be managed only when every role it has could be assigned
//   to it, and an administrator account only with platform:security:update:administrator; the own account always.
angular.module('platformWebApp')
    .factory('platformWebApp.roleAssignmentPolicy', ['$http', 'platformWebApp.authService', function ($http, authService) {
        var permissionName = 'platform:security:update:role';

        var userManagementPermissions = [
            'platform:security:create', 'platform:security:update', 'platform:security:delete',
            'platform:security:update:role', 'platform:security:update:accounttype', 'platform:security:update:administrator',
            'platform:security:roles:create', 'platform:security:roles:update', 'platform:security:roles:delete',
            'platform:security:generateToken', 'platform:security:revokeToken', 'platform:security:loginOnBehalf'
        ];

        function lower(value) {
            return (value || '').toLowerCase();
        }

        function scopeValues(permission, type) {
            return _.map(_.filter(permission.assignedScopes || [], function (x) {
                return lower(x.type) === lower(type);
            }), function (x) { return lower(x.scope); });
        }

        // Whether the permission allows everything the other one allows: every scope type that limits it also limits the
        // other one, to some of the same values
        function isAtLeastAsWide(permission, other) {
            var types = _.uniq(_.map(permission.assignedScopes || [], function (x) { return lower(x.type); }));
            return _.all(types, function (type) {
                var values = scopeValues(permission, type);
                var otherValues = scopeValues(other, type);
                return otherValues.length > 0 && _.all(otherValues, function (value) { return _.contains(values, value); });
            });
        }

        // allowAll: an administrator, or the signed-in user's details could not be read (the platform still checks)
        function createPolicy(allowAll, permissions, currentUserName, canManageAdministrators) {
            var updateRolePermissions = _.filter(permissions, function (x) { return x.name === permissionName; });

            var policy = {
                // Whether the role (by name) may be assigned to or removed from users of these account types
                isAssignable: function (roleName, accountTypes) {
                    if (allowAll) {
                        return true;
                    }

                    var name = lower(roleName);
                    var types = _.map(_.compact(accountTypes), lower);

                    return _.any(updateRolePermissions, function (permission) {
                        var roles = scopeValues(permission, 'RoleScope');
                        var accountTypeScopes = scopeValues(permission, 'AccountTypeScope');
                        return (!roles.length || _.contains(roles, name)) &&
                            (!accountTypeScopes.length || _.all(types.length ? types : ['customer'], function (t) { return _.contains(accountTypeScopes, t); }));
                    });
                },
                // The user management permissions of the role that the signed-in user does not have at least as widely;
                // none when the role came without its permissions
                getPermissionsNotHeld: function (role) {
                    if (allowAll || !role || !role.permissions) {
                        return [];
                    }

                    return _.uniq(_.pluck(_.filter(role.permissions, function (rolePermission) {
                        return _.contains(userManagementPermissions, rolePermission.name) &&
                            !_.any(permissions, function (x) { return x.name === rolePermission.name && isAtLeastAsWide(x, rolePermission); });
                    }), 'name'));
                },
                canAssignRole: function (role, accountTypes) {
                    return policy.isAssignable(role && role.name, accountTypes) && policy.getPermissionsNotHeld(role).length === 0;
                },
                canManage: function (account) {
                    if (allowAll || !account) {
                        return true;
                    }

                    if (currentUserName && lower(account.userName) === lower(currentUserName)) {
                        return true;
                    }

                    if (account.isAdministrator) {
                        return !!canManageAdministrators;
                    }

                    return _.all(_.filter(account.roles || [], function (x) { return x && x.name; }), function (role) {
                        return policy.canAssignRole(role, [account.userType]);
                    });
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
                    var permissions = _.compact(_.flatten(_.map(user.data.roles || [], function (x) { return x.permissions || []; })));
                    return createPolicy(false, permissions, current.data.userName, canManageAdministrators);
                });
            }).catch(function () {
                return createPolicy(true, []);
            });
        }

        return {
            permissionName: permissionName,
            load: load
        };
    }]);
