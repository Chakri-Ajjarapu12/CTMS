const passengerService = require('../services/passengerService');
const { isUuid } = require('../validators/transportValidator');

function assertValidId(id) {
  if (!isUuid(id)) {
    const err = new Error('Invalid passenger ID.');
    err.statusCode = 400;
    throw err;
  }
}

async function adminList(req, res, next) {
  try {
    const data = await passengerService.listPassengers({
      search: req.query.search,
      applicantType: req.query.applicant_type || req.query.category,
      allocationStatus: req.query.status || req.query.allocation_status,
      routeId: req.query.route_id,
      scheduleId: req.query.schedule_id,
      academicPeriod: req.query.academic_period,
      page: Math.max(1, Number.parseInt(req.query.page, 10) || 1),
      limit: Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 15)),
    });
    res.status(200).json({ success: true, message: 'Passengers retrieved.', data });
  } catch (error) {
    next(error);
  }
}

async function adminGetById(req, res, next) {
  try {
    assertValidId(req.params.id);
    const passenger = await passengerService.getPassengerById(req.params.id);
    res.status(200).json({ success: true, message: 'Passenger details retrieved.', data: { passenger } });
  } catch (error) {
    next(error);
  }
}

async function adminUpdateStatus(req, res, next) {
  try {
    assertValidId(req.params.id);
    const passenger = await passengerService.updatePassengerStatus(
      req.params.id,
      {
        status: req.body?.status || req.body?.allocation_status,
        reason: req.body?.reason,
        seat_number: req.body?.seat_number,
      },
      req.user.id
    );
    res.status(200).json({ success: true, message: 'Passenger allocation updated.', data: { passenger } });
  } catch (error) {
    next(error);
  }
}

async function listMine(req, res, next) {
  try {
    const allocations = await passengerService.getMyPassengers(req.user.id);
    res.status(200).json({
      success: true,
      message: 'Passenger allocations retrieved.',
      data: { allocations },
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  adminList,
  adminGetById,
  adminUpdateStatus,
  listMine,
};
