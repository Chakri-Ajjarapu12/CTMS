const passService = require('../services/transportPassService');
const { isUuid } = require('../validators/transportValidator');

function assertValidId(id) {
  if (!isUuid(id)) {
    const err = new Error('Invalid pass ID.');
    err.statusCode = 400;
    throw err;
  }
}

async function listMine(req, res, next) {
  try {
    const passes = await passService.getMyPasses(req.user.id);
    res.status(200).json({ success: true, message: 'Transport passes retrieved.', data: { passes } });
  } catch (error) {
    next(error);
  }
}

async function getQrSvg(req, res, next) {
  try {
    assertValidId(req.params.id);
    const svg = await passService.getPassQrSvg(req.params.id, req.user);
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.status(200).send(svg);
  } catch (error) {
    next(error);
  }
}

async function adminList(req, res, next) {
  try {
    const data = await passService.listAdminPasses({
      search: req.query.search,
      status: req.query.status,
      applicantType: req.query.applicant_type || req.query.category,
      routeId: req.query.route_id,
      page: Math.max(1, Number.parseInt(req.query.page, 10) || 1),
      limit: Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 15)),
    });
    res.status(200).json({ success: true, message: 'Transport passes retrieved.', data });
  } catch (error) {
    next(error);
  }
}

async function adminGetById(req, res, next) {
  try {
    assertValidId(req.params.id);
    const pass = await passService.getAdminPassById(req.params.id);
    res.status(200).json({ success: true, message: 'Transport pass retrieved.', data: { pass } });
  } catch (error) {
    next(error);
  }
}

async function adminSuspend(req, res, next) {
  try {
    assertValidId(req.params.id);
    const pass = await passService.suspendPass(req.params.id, req.user.id, req.body?.reason);
    res.status(200).json({ success: true, message: 'Transport pass suspended.', data: { pass } });
  } catch (error) {
    next(error);
  }
}

async function adminRevoke(req, res, next) {
  try {
    assertValidId(req.params.id);
    const pass = await passService.revokePass(req.params.id, req.user.id, req.body?.reason);
    res.status(200).json({ success: true, message: 'Transport pass revoked.', data: { pass } });
  } catch (error) {
    next(error);
  }
}

async function adminVerify(req, res, next) {
  try {
    const result = await passService.verifyPassToken(
      req.body?.token || req.body?.verification_token,
      req.user.id
    );
    res.status(200).json({
      success: true,
      message: result.message,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  listMine,
  getQrSvg,
  adminList,
  adminGetById,
  adminSuspend,
  adminRevoke,
  adminVerify,
};
