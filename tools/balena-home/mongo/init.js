db.getSiblingDB('companion').createUser({
  user: 'companion',
  pwd: require('fs').readFileSync('/run/db-login/password', 'utf8').trim(),
  roles: [{ role: 'readWrite', db: 'companion' }],
});
